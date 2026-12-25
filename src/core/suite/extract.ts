/**
 * Finding the answer inside a model's reply. Models wrap answers in prose, markdown, code
 * fences and LaTeX; the graders below look past that wrapping so a quality score measures
 * the answer, not the formatting (the `instructions` checks measure formatting on purpose).
 *
 * Replies are untrusted: a monitor's owner writes the prompt and can make the model emit any
 * text. Every function here is therefore linear in the reply length. Regexes have no two
 * adjacent quantifiers that can match the same characters, and loops bound how often they rescan;
 * checks.test.ts times them on adversarial replies.
 */

// "ANSWER: x", "**Answer:** x", "Final answer: x", "> ANSWER: x". Anchored to a line start so
// prose like "the answer: it depends" mid-sentence is not mistaken for the marker. The emphasis
// after "answer" is `(?:[*_]+[ \t]*)?`, not `[*_]*[ \t]*`: two adjacent `[ \t]*` would split a run of
// spaces in quadratically many ways before failing.
const MARKER = /^[ \t>*_#-]*(?:final[ \t]+)?answer[ \t]*(?:[*_]+[ \t]*)?[:：][ \t]*(.*)$/gim;
const BOXED = /\\boxed\{((?:[^{}]|\{[^{}]*\})*)\}/g;

/**
 * The text the model marked as its answer: the last `ANSWER:` line (models sometimes restate
 * the instruction before answering, so the last one wins), else the last LaTeX `\boxed{}`.
 * Null when the reply has neither.
 */
export function extractMarkedAnswer(text: string): string | null {
  const lines = [...text.matchAll(MARKER)];
  const last = lines.at(-1);
  if (last) {
    const sameLine = last[1].trim();
    if (stripWrapping(sameLine) !== '') return sameLine;
    // "ANSWER:" alone on a line, answer on the next non-empty line.
    const next = text.slice(last.index + last[0].length).split('\n').find((l) => l.trim() !== '');
    if (next !== undefined) return next.trim();
  }
  const boxed = [...text.matchAll(BOXED)].at(-1);
  return boxed ? boxed[1].trim() : null;
}

/** Last non-empty line, for replies that put the answer last without a marker. */
export function lastLine(text: string): string {
  return text.trim().split('\n').at(-1)?.trim() ?? '';
}

// Characters that wrap an answer without being part of it: whitespace, quotes, markdown
// emphasis and code ticks, LaTeX dollars, and sentence punctuation at the end.
const WRAP_START = /[\s"'“”‘’`*_$]/;
const WRAP_END = /[\s"'“”‘’`*_$.,;:!]/;

// A loop, not `/[…]+$/`: an unanchored run-then-`$` regex retries from every position of a long
// run of spaces and is quadratic.
function stripWrapping(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && WRAP_START.test(s[start])) start++;
  while (end > start && WRAP_END.test(s[end - 1])) end--;
  return s.slice(start, end);
}

/**
 * Canonical form for comparing short answers: Unicode-normalised, LaTeX text commands and
 * markdown bold/code removed, wrapping quotes and trailing punctuation stripped, whitespace
 * collapsed, lower case.
 */
export function normalizeAnswer(s: string): string {
  const unwrapped = s
    .normalize('NFKC')
    .replace(/\\(?:text|textbf|mathrm|boxed)\{([^{}]*)\}/g, '$1')
    .replace(/\\[()[\]]/g, '')
    .replace(/\*\*|`/g, '')
    .replace(/[‘’]/g, "'");
  return stripWrapping(unwrapped).replace(/\s+/g, ' ').toLowerCase();
}

// A number as models write it: optional sign, thousands separators only in valid groups of
// three ("1,234" yes, "1,2" is two numbers), decimals, exponent, and an optional "/denominator".
// The lookbehind keeps digits inside words ("v2", "x86") from counting.
const NUMBER = /(?<![\w.])-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[-+]?\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?/gi;

function numberSource(text: string): string {
  return text
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\,|\{,\}/g, (m) => (m === '\\,' ? '' : ','))
    .replace(/[−–](?=\d)/g, '-')
    .replace(/[$€£¥]/g, '');
}

function parseNumber(raw: string): number {
  const [num, den] = raw.replace(/,/g, '').split('/');
  return den === undefined ? Number(num) : Number(num) / Number(den);
}

/**
 * The numeric answer: the first number on the marked answer line, else the last number in the
 * reply (the conclusion usually comes last). With `unit`, only numbers immediately followed by
 * that unit count, so "12 km" matches unit "km" and a bare "12" does not. Pass `marked` when the
 * caller already has `extractMarkedAnswer(text)`, to avoid scanning the reply again.
 */
export function extractNumber(text: string, unit?: string, marked = extractMarkedAnswer(text)): number | null {
  const source = numberSource(marked ?? text);
  // Sticky and positioned with lastIndex, not run on a slice: slicing after every number is quadratic.
  const unitAfter = unit ? new RegExp(`\\s*${escapeRegex(unit)}(?![a-z])`, 'iy') : null;
  const found = [...source.matchAll(NUMBER)].filter((m) => {
    if (!unitAfter) return true;
    unitAfter.lastIndex = m.index + m[0].length;
    return unitAfter.test(source);
  });
  const pick = marked === null ? found.at(-1) : found[0];
  if (!pick) return null;
  const value = parseNumber(pick[0]);
  return Number.isFinite(value) ? value : null;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Bare JSON is looked for from at most this many opening brackets. Each try scans to the end of
 * the reply in the worst case, so the cap is what keeps the search linear; real replies put their
 * JSON well before the 20th bracket.
 */
const MAX_JSON_STARTS = 20;

/**
 * The JSON value in a reply: the whole reply if it parses, else the first fenced code block that
 * parses, else the first balanced `{...}` or `[...]` (from the first MAX_JSON_STARTS brackets)
 * that parses. Wrapped in an object because `null` is a valid answer; null when nothing parses.
 */
export function extractJson(text: string): { value: unknown } | null {
  const whole = tryParse(text.trim());
  if (whole) return whole;
  // Splitting on the fence marker reads every fenced block in one pass; odd parts are inside a
  // fence, and the last part is skipped when its fence is never closed.
  const parts = text.split('```');
  for (let i = 1; i < parts.length - 1; i += 2) {
    const parsed = tryParse(parts[i].replace(/^[\w-]*[ \t]*\n?/, '').trim());
    if (parsed) return parsed;
  }
  let starts = 0;
  for (let i = 0; i < text.length && starts < MAX_JSON_STARTS; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    starts++;
    const end = balancedEnd(text, i);
    if (end === -1) continue;
    const parsed = tryParse(text.slice(i, end + 1));
    if (parsed) return parsed;
  }
  return null;
}

export function tryParse(s: string): { value: unknown } | null {
  if (s === '') return null;
  try {
    return { value: JSON.parse(s) };
  } catch {
    // Not JSON is an expected outcome here, not an error: the caller tries the next candidate.
    return null;
  }
}

/** Index of the bracket closing the one at `start`, skipping brackets inside strings; -1 if unbalanced. */
function balancedEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}
