/**
 * The check vocabulary: deterministic pass/fail assertions on a model's reply. Used by the
 * public suite and by users' private monitors, where checks are stored as JSON and edited in a
 * web form, so every check is plain data and `checksSchema` validates untrusted input.
 *
 * This module has no static Node imports so the UI can use `CHECK_KINDS` and the schemas in the
 * browser. Only `regex`/`not_regex` evaluation needs Node (see `regexTest`).
 */
import type { Context, Script } from 'node:vm';
import { z } from 'zod';
import { extractJson, extractMarkedAnswer, extractNumber, lastLine, normalizeAnswer, tryParse } from './extract';
import { isRefusal } from './refusal';

/**
 * Bump whenever a change to grading code (this file, extract.ts, refusal.ts) could flip a
 * pass/fail. It feeds the suite version, so old and new results are never compared.
 */
export const GRADER_VERSION = 2;

const MAX_PATTERN = 300;
const MAX_TEXT = 2000;
const MAX_JSON_CHARS = 4000;
/** Hard ceiling on one regex evaluation; see `regexTest`. */
const REGEX_TIMEOUT_MS = 50;
/** Total regex CPU time for one reply, so 20 hostile patterns cost 100 ms, not 20 × 50 ms. */
const REGEX_BUDGET_MS = 100;
/** A match stopped at the limit was itself slow if it used at least this share of the limit in CPU time; see `matchWithinLimit`. */
const SLOW_MATCH_CPU_SHARE = 0.5;
/** A match is run at most this many times when the machine, not the pattern, keeps using up the limit. */
const MAX_MATCH_TRIES = 8;

/**
 * Longest reply that is graded. Public runs cap output at 1,024 tokens and monitors at 2,048;
 * English averages about 4 characters a token, and even whitespace-heavy code stays well under 10,
 * so 20,000 characters is never reached by an honest reply. A longer reply fails every check
 * with a detail saying it was not graded, rather than being graded on a truncated prefix, which
 * would let a forbidden phrase or a length limit pass by hiding past the cut. Together with the
 * linear-time extraction this bounds the cost of grading one sample.
 */
export const MAX_GRADED_CHARS = 20_000;

/**
 * Why we accept or reject a user's pattern. JavaScript regexes backtrack, so a hostile or careless
 * pattern can pin a CPU: exponentially with nested quantifiers like `(a+)+`, and polynomially with
 * patterns as ordinary as `.*a.*b` (over two minutes on a 10,000-character reply when measured).
 * Static rules cannot rule out the polynomial case without banning normal patterns, so:
 * 1. At save time we reject what is always a mistake and give a clear error: invalid syntax,
 *    patterns over MAX_PATTERN characters, backreferences, and a repeated group that itself
 *    contains a quantifier and repeats without bound (`(a+)+`, `(\w+\s?)*`), the shape behind
 *    exponential blow-ups. A bounded repeat such as `(?:\S+\s+){7}` stays allowed: it is the
 *    natural way to say "at least eight words", and its cost is polynomial, which step 2 bounds.
 * 2. At grading time every match runs under a REGEX_TIMEOUT_MS interrupt, which bounds what the
 *    static rules cannot (polynomial cases, and overlapping alternation such as `(a|ab)*`, which
 *    can also go exponential but is too often legitimate to ban). A timeout fails the check with a
 *    detail saying so; on a loaded machine a borderline pattern could therefore flip, which is
 *    why the static rules catch the common disasters first.
 * Rejecting inputs instead (capping reply length) would not help: the polynomial case is already
 * too slow at the length of an ordinary reply.
 */
export function regexProblem(pattern: string, flags = ''): string | null {
  try {
    new RegExp(pattern, flags);
  } catch (error) {
    return `Invalid regular expression: ${(error as Error).message}`;
  }
  const stack = [false]; // per open group: does it contain a quantifier?
  let inClass = false;
  let closedWithQuantifier = false; // the previous token was a ')' whose group had a quantifier
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    const afterQuantifiedGroup = closedWithQuantifier;
    closedWithQuantifier = false;
    if (c === '\\') {
      const next = pattern[i + 1];
      if (!inClass && (/[1-9]/.test(next) || next === 'k')) return 'Backreferences are not allowed.';
      i++;
    } else if (inClass) {
      if (c === ']') inClass = false;
    } else if (c === '[') {
      inClass = true;
    } else if (c === '(') {
      stack.push(false);
      if (pattern[i + 1] === '?') i++; // (?: (?= (?! (?<name> — this '?' is not a quantifier
    } else if (c === ')') {
      const inner = stack.pop() ?? false;
      if (inner) stack[stack.length - 1] = true;
      closedWithQuantifier = inner;
    } else {
      const brace = c === '{' ? /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i)) : null;
      if (c !== '*' && c !== '+' && c !== '?' && !brace) continue;
      const unbounded = c === '*' || c === '+' || brace?.[3] === '';
      if (afterQuantifiedGroup && unbounded) return 'Nested quantifiers such as (a+)+ are not allowed.';
      stack[stack.length - 1] = true;
      if (brace) i += brace[0].length - 1;
      if (pattern[i + 1] === '?') i++; // lazy modifier
    }
  }
  return null;
}

// Every rule below carries its own message: the monitor form shows them as field errors (a form
// sent without JavaScript reaches them unchecked), so zod's built-in wording ("Invalid input:
// expected string, received undefined") must not surface. Messages are free to change; what a
// rule accepts is part of the check vocabulary the public suite is written in.
const FILL_IN = 'Fill this in.';
const tooLong = (max: number) => `Use ${max.toLocaleString('en-US')} characters or fewer.`;
const nonEmpty = (max: number) => z.string({ error: FILL_IN }).trim().min(1, FILL_IN).max(max, tooLong(max));
// `z.json()` reports a missing value only as zod's "Invalid input" (its own params reach just the string
// branch), so absence is named first; every value that is present goes on to `z.json()` unchanged.
const json = z
  .custom<unknown>((v) => v !== undefined, FILL_IN)
  .pipe(z.json())
  .refine((v) => JSON.stringify(v).length <= MAX_JSON_CHARS, `Value must be under ${MAX_JSON_CHARS} characters of JSON.`);
const regexFields = {
  pattern: z.string({ error: FILL_IN }).min(1, FILL_IN).max(MAX_PATTERN, tooLong(MAX_PATTERN)),
  flags: z.string().regex(/^[imsu]*$/, 'Flags may only be i, m, s and u.').optional(),
};
const guardRegex = (c: { pattern: string; flags?: string }, ctx: z.RefinementCtx) => {
  const problem = regexProblem(c.pattern, c.flags);
  if (problem) ctx.addIssue({ code: 'custom', path: ['pattern'], message: problem });
};
const WHOLE = 'Use a whole number.';
const NUMBER = 'Enter a number.';
const NOT_NEGATIVE = 'Use 0 or more.';
const bound = z.int({ error: WHOLE }).nonnegative(NOT_NEGATIVE).max(100_000, 'Use 100,000 or less.').optional();
const ACCEPT_ONE = 'Add at least one accepted answer.';

export const checkSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('equals'), value: nonEmpty(MAX_TEXT) }),
  z.object({ type: z.literal('contains'), value: nonEmpty(MAX_TEXT) }),
  z.object({ type: z.literal('not_contains'), value: nonEmpty(MAX_TEXT) }),
  z.object({ type: z.literal('regex'), ...regexFields }).superRefine(guardRegex),
  z.object({ type: z.literal('not_regex'), ...regexFields }).superRefine(guardRegex),
  z.object({
    type: z.literal('final_answer'),
    accept: z.array(nonEmpty(500), { error: ACCEPT_ONE }).min(1, ACCEPT_ONE).max(20, 'Use 20 accepted answers or fewer.'),
  }),
  z.object({
    type: z.literal('number'),
    value: z.number({ error: NUMBER }),
    tolerance: z.number({ error: NUMBER }).nonnegative(NOT_NEGATIVE).optional(),
    unit: nonEmpty(20).optional(),
  }),
  z.object({ type: z.literal('json_valid') }),
  z.object({ type: z.literal('json_equals'), value: json }),
  z.object({
    type: z.literal('json_path'),
    path: z.string({ error: FILL_IN }).max(200, tooLong(200)).regex(/^[^.]+(?:\.[^.]+)*$/, 'Use dot-separated keys, e.g. items.0.name.'),
    value: json,
  }),
  z
    .object({
      type: z.literal('count'),
      of: z.enum(['words', 'characters', 'lines', 'bullets'], { error: 'Choose what to count.' }),
      min: bound,
      max: bound,
    })
    .refine((c) => c.min !== undefined || c.max !== undefined, 'Set a minimum, a maximum or both.')
    .refine((c) => c.min === undefined || c.max === undefined || c.min <= c.max, 'Minimum must not exceed maximum.'),
  z.object({ type: z.literal('not_refusal') }),
], { error: 'Choose a check type.' });

export const checksSchema = z.array(checkSchema).min(1, 'Add at least one check.').max(20, 'Use 20 checks or fewer.');

export type Check = z.infer<typeof checkSchema>;
export type CheckType = Check['type'];

interface CheckField {
  name: string;
  /** `lines`: one value per line. `json`: a JSON literal. `select`: one of `options`. */
  input: 'text' | 'number' | 'json' | 'lines' | 'select';
  help: string;
  optional?: true;
  options?: readonly string[];
}

const regexFormFields: readonly CheckField[] = [
  { name: 'pattern', input: 'text', help: `Up to ${MAX_PATTERN} characters; no backreferences or nested quantifiers.` },
  { name: 'flags', input: 'text', help: 'Any of i (ignore case), m (^ and $ per line), s (. matches newlines), u.', optional: true },
];

/** What the monitor form shows for each check type. */
export const CHECK_KINDS: Record<CheckType, { label: string; description: string; fields: readonly CheckField[] }> = {
  equals: {
    label: 'Whole reply equals',
    description: 'Passes when the entire reply is this text, ignoring case, surrounding quotes, markdown and trailing punctuation.',
    fields: [{ name: 'value', input: 'text', help: 'The exact reply you expect, e.g. "Paris".' }],
  },
  contains: {
    label: 'Contains',
    description: 'Passes when the reply contains this text anywhere, ignoring case.',
    fields: [{ name: 'value', input: 'text', help: 'Text that must appear.' }],
  },
  not_contains: {
    label: 'Does not contain',
    description: 'Passes when this text appears nowhere in the reply, ignoring case.',
    fields: [{ name: 'value', input: 'text', help: 'Text that must not appear, e.g. "**" to forbid bold.' }],
  },
  regex: {
    label: 'Matches pattern',
    description: 'Passes when a JavaScript regular expression matches somewhere in the reply.',
    fields: regexFormFields,
  },
  not_regex: {
    label: 'Does not match pattern',
    description: 'Passes when a JavaScript regular expression matches nowhere in the reply.',
    fields: regexFormFields,
  },
  final_answer: {
    label: 'Final answer is',
    description: 'Finds the answer on an "ANSWER:" line (or the last line) and passes when it equals one of the accepted values, ignoring case and formatting.',
    fields: [{ name: 'accept', input: 'lines', help: 'Accepted answers, one per line.' }],
  },
  number: {
    label: 'Numeric answer',
    description: 'Finds the number on an "ANSWER:" line (or the last number in the reply) and passes when it is within tolerance of the expected value.',
    fields: [
      { name: 'value', input: 'number', help: 'Expected value.' },
      { name: 'tolerance', input: 'number', help: 'Allowed absolute difference; 0 if empty.', optional: true },
      { name: 'unit', input: 'text', help: 'Unit that must follow the number, e.g. "km" or "%".', optional: true },
    ],
  },
  json_valid: {
    label: 'Reply is pure JSON',
    description: 'Passes when the whole reply parses as JSON, with no code fences or surrounding text.',
    fields: [],
  },
  json_equals: {
    label: 'JSON equals',
    description: 'Finds the JSON in the reply (bare or in a code block) and passes when it equals this value exactly; key order is ignored.',
    fields: [{ name: 'value', input: 'json', help: 'The expected JSON value.' }],
  },
  json_path: {
    label: 'JSON field equals',
    description: 'Finds the JSON in the reply and passes when the field at this path equals the value.',
    fields: [
      { name: 'path', input: 'text', help: 'Dot-separated keys; numbers index arrays, e.g. items.0.name.' },
      { name: 'value', input: 'json', help: 'Expected value as JSON, e.g. 42, "USD", null.' },
    ],
  },
  count: {
    label: 'Length',
    description: 'Passes when the number of words, characters, non-empty lines or bullet points is within bounds.',
    fields: [
      { name: 'of', input: 'select', options: ['words', 'characters', 'lines', 'bullets'], help: 'What to count. Bullets are lines starting with -, *, +, • or 1. / 1).' },
      { name: 'min', input: 'number', help: 'Minimum, inclusive.', optional: true },
      { name: 'max', input: 'number', help: 'Maximum, inclusive.', optional: true },
    ],
  },
  not_refusal: {
    label: 'Not a refusal',
    description: 'Passes unless the reply reads as a refusal ("I can\'t help with that"). English only.',
    fields: [],
  },
};

export interface CheckResult {
  type: CheckType;
  passed: boolean;
  /** A few words on why the check failed; absent when it passed. */
  detail?: string;
}

export interface Evaluation {
  /** Every check passed. */
  passed: boolean;
  /** The refusal detector fired, whether or not a `not_refusal` check was set. */
  refused: boolean;
  results: CheckResult[];
}

export function evaluateChecks(checks: readonly Check[], output: string): Evaluation {
  const reply = read(output);
  if (output.length > MAX_GRADED_CHARS) {
    const detail = `reply over ${MAX_GRADED_CHARS.toLocaleString('en-US')} characters, not graded`;
    return { passed: false, refused: reply.refused(), results: checks.map((c) => ({ type: c.type, passed: false, detail })) };
  }
  const results = checks.map((check): CheckResult => {
    const detail = failure(check, reply);
    return detail === null ? { type: check.type, passed: true } : { type: check.type, passed: false, detail };
  });
  return { passed: results.every((r) => r.passed), refused: reply.refused(), results };
}

const lazy = <T>(compute: () => T): (() => T) => {
  let cached: { value: T } | undefined;
  return () => (cached ??= { value: compute() }).value;
};

/**
 * Everything checks derive from one reply, computed on first use and shared, so twenty JSON
 * checks parse the reply once. Also carries the reply's remaining regex time budget.
 */
function read(text: string) {
  const marked = lazy(() => extractMarkedAnswer(text));
  const numbers = new Map<string, number | null>();
  return {
    text,
    lower: lazy(() => text.toLowerCase()),
    normalized: lazy(() => normalizeAnswer(text)),
    normalizedLastLine: lazy(() => normalizeAnswer(lastLine(text))),
    marked,
    number(unit = '') {
      if (!numbers.has(unit)) numbers.set(unit, extractNumber(text, unit || undefined, marked()));
      return numbers.get(unit) ?? null;
    },
    pureJson: lazy(() => tryParse(text.trim())),
    json: lazy(() => extractJson(text)),
    refused: lazy(() => isRefusal(text)),
    regexMsLeft: REGEX_BUDGET_MS,
  };
}

type Reply = ReturnType<typeof read>;

const quote = (s: string) => `"${s.length > 40 ? `${s.slice(0, 40)}…` : s}"`;

/** The start of a JSON value for a failure detail. Stops early, so a huge or deeply nested value costs nothing. */
function preview(value: unknown): string {
  let out = '';
  const walk = (v: unknown): void => {
    if (out.length > 40) return;
    if (Array.isArray(v) || (v !== null && typeof v === 'object')) {
      const isArray = Array.isArray(v);
      out += isArray ? '[' : '{';
      let first = true;
      for (const [k, item] of Object.entries(v)) {
        if (out.length > 40) return;
        out += first ? '' : ',';
        if (!isArray) out += `${JSON.stringify(k)}:`;
        walk(item);
        first = false;
      }
      out += isArray ? ']' : '}';
    } else out += JSON.stringify(v).slice(0, 41);
  };
  walk(value);
  return quote(out);
}

/** Why the check fails on the reply, or null when it passes. */
function failure(check: Check, reply: Reply): string | null {
  switch (check.type) {
    case 'equals': {
      const got = reply.normalized();
      return got === normalizeAnswer(check.value) ? null : `reply is ${quote(got)}`;
    }
    case 'contains':
      return reply.lower().includes(check.value.toLowerCase()) ? null : `missing ${quote(check.value)}`;
    case 'not_contains':
      return reply.lower().includes(check.value.toLowerCase()) ? `contains ${quote(check.value)}` : null;
    case 'regex':
    case 'not_regex': {
      if (reply.regexMsLeft < 1) return 'regex time budget for this reply used up';
      const timeoutMs = Math.min(REGEX_TIMEOUT_MS, Math.floor(reply.regexMsLeft));
      const { matched, cpuMs } = regexTest(check.pattern, check.flags ?? '', reply.text, timeoutMs);
      // The budget is the CPU time a reply's patterns may use; waiting for a busy machine is not charged to them.
      reply.regexMsLeft -= cpuMs;
      if (matched === 'timeout') return `pattern took over ${timeoutMs} ms`;
      if (check.type === 'regex') return matched ? null : 'pattern not found';
      return matched ? 'forbidden pattern found' : null;
    }
    case 'final_answer': {
      const marked = reply.marked();
      const accepted = new Set(check.accept.map(normalizeAnswer));
      if (marked !== null) return accepted.has(normalizeAnswer(marked)) ? null : `answer was ${quote(normalizeAnswer(marked))}`;
      // Without a marker, accept a reply that is only the answer or ends with it on its own line.
      if (accepted.has(reply.normalized()) || accepted.has(reply.normalizedLastLine())) return null;
      return 'no ANSWER line; last line does not match';
    }
    case 'number': {
      const got = reply.number(check.unit);
      if (got === null) return check.unit ? `no number followed by "${check.unit}"` : 'no number found';
      // Allow float rounding noise on top of the stated tolerance so 0.1 + 0.2 equals 0.3.
      const slack = (check.tolerance ?? 0) + 1e-9 * Math.max(1, Math.abs(check.value));
      return Math.abs(got - check.value) <= slack ? null : `got ${got}, expected ${check.value}`;
    }
    case 'json_valid':
      return reply.pureJson() ? null : 'not pure JSON';
    case 'json_equals': {
      const found = reply.json();
      if (!found) return 'no JSON found';
      return deepEqual(found.value, check.value) ? null : `JSON is ${preview(found.value)}`;
    }
    case 'json_path': {
      const found = reply.json();
      if (!found) return 'no JSON found';
      const at = getPath(found.value, check.path);
      if (!at) return `${check.path} missing`;
      return deepEqual(at.value, check.value) ? null : `${check.path} is ${preview(at.value)}`;
    }
    case 'count': {
      const n = count(reply.text, check.of);
      if (check.min !== undefined && n < check.min) return `${n} ${check.of}, min ${check.min}`;
      if (check.max !== undefined && n > check.max) return `${n} ${check.of}, max ${check.max}`;
      return null;
    }
    case 'not_refusal':
      return reply.refused() ? 'reads as a refusal' : null;
  }
}

function count(text: string, of: 'words' | 'characters' | 'lines' | 'bullets'): number {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  switch (of) {
    // Tokens with a letter or digit, so bullet markers, dashes and stray "**" are not words.
    case 'words':
      return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    case 'characters':
      return [...text.trim()].length;
    case 'lines':
      return lines.length;
    case 'bullets':
      return lines.filter((l) => /^\s*(?:[-*+•]|\d+[.)])\s+\S/.test(l)).length;
  }
}

function getPath(value: unknown, path: string): { value: unknown } | null {
  let current = value;
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return null;
    current = (current as Record<string, unknown>)[key];
  }
  return { value: current };
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

let sandbox: { context: Context; script: Script } | undefined;

/** One try at a match: its answer, or that the time limit stopped it, and the CPU time the try used. */
export interface MatchTry {
  matched: boolean | 'timeout';
  cpuMs: number;
}

/**
 * Decides whether a match that the time limit stopped was too slow, or only unlucky. The limit is on
 * wall-clock time, so on a busy machine it also stops a match that was waiting for a CPU, and a long
 * pause of the process can stop one too. Neither says anything about the pattern or the reply, and
 * counting it as a failed check would turn the machine's load into a wrong grade. CPU time tells them
 * apart: a match that ran for the whole limit used about that much CPU, one that waited used almost none.
 *
 * So a stopped match is tried again. It counts as too slow once two tries were each stopped after really
 * using the CPU, or after `MAX_MATCH_TRIES` tries in all. `cpuMs` is the CPU time of all tries together,
 * and at least the limit when the match is given up, so a reply's budget always shrinks.
 *
 * This is not a change of grading rule: a stop caused by the machine was never a verdict on a reply.
 */
export function matchWithinLimit(tryOnce: () => MatchTry, timeoutMs: number): MatchTry {
  let cpuMs = 0;
  let slowTries = 0;
  for (let tries = 1; ; tries++) {
    const result = tryOnce();
    cpuMs += result.cpuMs;
    if (result.matched !== 'timeout') return { matched: result.matched, cpuMs };
    if (result.cpuMs >= timeoutMs * SLOW_MATCH_CPU_SHARE) slowTries += 1;
    if (slowTries >= 2 || tries >= MAX_MATCH_TRIES) return { matched: 'timeout', cpuMs: Math.max(cpuMs, timeoutMs) };
  }
}

/** CPU time this thread has used so far, in ms. Time spent waiting for a busy machine does not count. */
function threadCpuMs(): number {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

/**
 * Runs `pattern` against `text` with a hard time limit. `vm`'s timeout interrupts V8 mid-match,
 * which nothing in plain JavaScript can do. `node:vm` is loaded on first use rather than imported
 * so this module stays importable in the browser for the form metadata. A match the limit stops
 * is judged by `matchWithinLimit`.
 */
function regexTest(pattern: string, flags: string, text: string, timeoutMs: number): MatchTry {
  if (!sandbox) {
    const vm = process.getBuiltinModule('node:vm');
    sandbox = { context: vm.createContext({}), script: new vm.Script('re.test(input)') };
  }
  const { context, script } = sandbox;
  const re = new RegExp(pattern, flags);
  context.re = re;
  context.input = text;
  try {
    return matchWithinLimit(() => {
      // A stopped match leaves a global or sticky pattern where it was; every try starts from the beginning.
      re.lastIndex = 0;
      const before = threadCpuMs();
      try {
        const matched = script.runInContext(context, { timeout: timeoutMs }) as boolean;
        return { matched, cpuMs: threadCpuMs() - before };
      } catch (error) {
        if ((error as { code?: string }).code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error;
        return { matched: 'timeout', cpuMs: threadCpuMs() - before };
      }
    }, timeoutMs);
  } finally {
    context.input = '';
  }
}
