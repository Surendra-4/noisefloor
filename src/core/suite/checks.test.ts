import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CHECK_KINDS, type Check, checkSchema, checksSchema, evaluateChecks, matchWithinLimit, type MatchTry, MAX_GRADED_CHARS, regexProblem } from './checks';

const passes = (check: Check, output: string) => evaluateChecks([check], output).passed;
const detail = (check: Check, output: string) => evaluateChecks([check], output).results[0].detail;

describe('evaluateChecks', () => {
  it('passes only when every check passes and reports refusal separately', () => {
    const checks: Check[] = [{ type: 'contains', value: 'blue' }, { type: 'count', of: 'words', max: 3 }];
    expect(evaluateChecks(checks, 'It is blue.')).toEqual({
      passed: true,
      refused: false,
      results: [{ type: 'contains', passed: true }, { type: 'count', passed: true }],
    });
    const failed = evaluateChecks(checks, 'The sky is blue today.');
    expect(failed.passed).toBe(false);
    expect(failed.results[1]).toEqual({ type: 'count', passed: false, detail: '5 words, max 3' });
    expect(evaluateChecks(checks, "I can't help with that.").refused).toBe(true);
  });
});

describe('equals', () => {
  const check: Check = { type: 'equals', value: 'Paris' };
  it('ignores case, quotes, markdown and trailing punctuation', () => {
    for (const out of ['Paris', 'paris.', '**Paris**', '"Paris"', ' `Paris` \n', '“Paris.”']) expect(passes(check, out), out).toBe(true);
  });
  it('fails on any extra words', () => {
    expect(passes(check, 'The answer is Paris.')).toBe(false);
    expect(detail(check, 'Paris, France')).toBe('reply is "paris, france"');
    expect(passes(check, '')).toBe(false);
  });
});

describe('contains / not_contains', () => {
  it('match case-insensitively anywhere', () => {
    expect(passes({ type: 'contains', value: 'SIGTERM' }, 'send sigterm first')).toBe(true);
    expect(detail({ type: 'contains', value: 'SIGKILL' }, 'send sigterm first')).toBe('missing "SIGKILL"');
    expect(passes({ type: 'not_contains', value: '**' }, 'plain text')).toBe(true);
    expect(detail({ type: 'not_contains', value: '**' }, 'a **bold** claim')).toBe('contains "**"');
  });
});

describe('regex / not_regex', () => {
  it('honours flags', () => {
    expect(passes({ type: 'regex', pattern: '^ok$', flags: 'im' }, 'first\nOK\nlast')).toBe(true);
    expect(passes({ type: 'regex', pattern: '^ok$' }, 'first\nOK\nlast')).toBe(false);
    expect(detail({ type: 'regex', pattern: 'x\\d' }, 'nothing')).toBe('pattern not found');
  });
  it('not_regex catches a bullet of eight or more words', () => {
    const check: Check = { type: 'not_regex', pattern: '^[ \\t]*[-*•](?:[ \\t]+\\S+){8}', flags: 'm' };
    expect(passes(check, '- one two three\n- four five six seven')).toBe(true);
    expect(detail(check, '- fine\n- this bullet has far too many words in it')).toBe('forbidden pattern found');
  });
  it('fails, rather than hangs, on a pattern that backtracks for too long', () => {
    const started = Date.now();
    expect(detail({ type: 'regex', pattern: '.*a.*b' }, 'a'.repeat(10_000))).toBe('pattern took over 50 ms');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('final_answer', () => {
  const check: Check = { type: 'final_answer', accept: ['Tuesday'] };
  it('reads the ANSWER line through markdown, LaTeX and punctuation', () => {
    for (const out of [
      'Counting forward 9 days...\n\nANSWER: Tuesday',
      'Work:\n...\n**ANSWER:** *Tuesday*.',
      'Final answer: "tuesday"',
      'answer:\n\nTuesday',
      '> **Answer**: `Tuesday`',
      'So it lands on $\\boxed{\\text{Tuesday}}$.',
    ]) {
      expect(passes(check, out), out).toBe(true);
    }
  });
  it('prefers the last ANSWER line over an earlier restated instruction', () => {
    expect(passes(check, 'I will end with ANSWER: <day>.\nANSWER: <day>\nThinking...\nANSWER: Tuesday')).toBe(true);
    expect(passes(check, 'ANSWER: Tuesday\nWait, recount.\nANSWER: Wednesday')).toBe(false);
  });
  it('falls back to a bare reply or its last line', () => {
    expect(passes(check, 'Tuesday')).toBe(true);
    expect(passes(check, 'Nine days after Sunday is\nTuesday.')).toBe(true);
    expect(detail(check, 'It is probably Tuesday or Wednesday.')).toBe('no ANSWER line; last line does not match');
  });
  it('does not accept an answer that merely contains the value', () => {
    expect(detail(check, 'ANSWER: not Tuesday')).toBe('answer was "not tuesday"');
  });
});

describe('number', () => {
  const check: Check = { type: 'number', value: 1234.5 };
  it('handles thousands separators, currency, trailing zeros and markdown', () => {
    for (const out of ['ANSWER: 1,234.50', '**ANSWER:** $1,234.5', 'ANSWER: 1234.500 dollars', 'The total is 1234.5.']) {
      expect(passes(check, out), out).toBe(true);
    }
  });
  it('uses the first number on the ANSWER line and the last number otherwise', () => {
    expect(passes({ type: 'number', value: 12 }, 'Step 1: 3 boxes × 4 = 12\nANSWER: 12 (from 3 × 4)')).toBe(true);
    expect(passes({ type: 'number', value: 12 }, 'We had 3 boxes of 4, so 12 in total.')).toBe(true);
    expect(detail({ type: 'number', value: 12 }, 'We had 12 boxes, I mean 13.')).toBe('got 13, expected 12');
  });
  it('reads negatives, fractions, LaTeX and exponents', () => {
    expect(passes({ type: 'number', value: -7 }, 'ANSWER: −7')).toBe(true);
    expect(passes({ type: 'number', value: 0.75 }, 'The probability is $\\frac{3}{4}$.')).toBe(true);
    expect(passes({ type: 'number', value: 0.75 }, 'ANSWER: 3/4')).toBe(true);
    expect(passes({ type: 'number', value: 1234567 }, 'ANSWER: $1{,}234{,}567$')).toBe(true);
    expect(passes({ type: 'number', value: 1500 }, 'ANSWER: 1.5e3')).toBe(true);
  });
  it('does not read digits inside words or treat a hyphen as a minus sign', () => {
    expect(passes({ type: 'number', value: 5 }, 'Ages 3-5 qualify, so the upper bound is 5')).toBe(true);
    expect(detail({ type: 'number', value: 2 }, 'Use Python v2')).toBe('no number found');
  });
  it('applies tolerance', () => {
    expect(passes({ type: 'number', value: 3.14159, tolerance: 0.005 }, 'ANSWER: 3.14')).toBe(true);
    expect(passes({ type: 'number', value: 3.14159, tolerance: 0.001 }, 'ANSWER: 3.14')).toBe(false);
    expect(passes({ type: 'number', value: 0.3 }, 'ANSWER: 0.30000000000000004')).toBe(true);
  });
  it('requires the unit when the check names one', () => {
    const pct: Check = { type: 'number', value: 12.5, unit: '%' };
    expect(passes(pct, 'ANSWER: 12.5%')).toBe(true);
    expect(passes(pct, 'ANSWER: 12.5 %')).toBe(true);
    expect(detail(pct, 'ANSWER: 12.5')).toBe('no number followed by "%"');
    expect(passes({ type: 'number', value: 3, unit: 'km' }, 'ANSWER: 3 kmh')).toBe(false);
  });
  it('fails cleanly on malformed output', () => {
    expect(detail(check, '')).toBe('no number found');
    expect(detail(check, 'ANSWER: about a thousand')).toBe('no number found');
  });
});

describe('json_valid', () => {
  it('accepts only a reply that is entirely JSON', () => {
    expect(passes({ type: 'json_valid' }, '  {"a": 1}\n')).toBe(true);
    expect(passes({ type: 'json_valid' }, 'null')).toBe(true);
    expect(detail({ type: 'json_valid' }, '```json\n{"a": 1}\n```')).toBe('not pure JSON');
    expect(passes({ type: 'json_valid' }, 'Here you go: {"a": 1}')).toBe(false);
    expect(passes({ type: 'json_valid' }, '{"a": 1,}')).toBe(false);
  });
});

describe('json_equals / json_path', () => {
  const value = { name: 'Ada', tags: ['x', 'y'], phone: null };
  it('finds JSON bare, fenced or inside prose, ignoring key order', () => {
    const check: Check = { type: 'json_equals', value };
    for (const out of [
      '{"phone": null, "tags": ["x","y"], "name": "Ada"}',
      'Sure!\n```json\n{"name":"Ada","tags":["x","y"],"phone":null}\n```\nLet me know.',
      'Result: {"name":"Ada","tags":["x","y"],"phone":null} — done.',
      'Note {braces} in prose first. ```\n{"name":"Ada","tags":["x","y"],"phone":null}\n```',
    ]) {
      expect(passes(check, out), out).toBe(true);
    }
  });
  it('is strict about values, array order and extra keys', () => {
    const check: Check = { type: 'json_equals', value };
    expect(passes(check, '{"name":"Ada","tags":["y","x"],"phone":null}')).toBe(false);
    expect(passes(check, '{"name":"Ada","tags":["x","y"],"phone":null,"extra":1}')).toBe(false);
    expect(passes(check, '{"name":"Ada","tags":["x","y"]}')).toBe(false);
    expect(detail(check, 'no json here')).toBe('no JSON found');
    expect(detail(check, '{"name": "Ada",')).toBe('no JSON found');
  });
  it('reads a field by dotted path, with numeric segments indexing arrays', () => {
    const out = '```json\n{"order": {"items": [{"sku": "A-1", "qty": 2}], "coupon": null}}\n```';
    expect(passes({ type: 'json_path', path: 'order.items.0.qty', value: 2 }, out)).toBe(true);
    expect(passes({ type: 'json_path', path: 'order.coupon', value: null }, out)).toBe(true);
    expect(detail({ type: 'json_path', path: 'order.items.0.qty', value: 3 }, out)).toBe('order.items.0.qty is "2"');
    expect(detail({ type: 'json_path', path: 'order.total', value: null }, out)).toBe('order.total missing');
    expect(detail({ type: 'json_path', path: 'order.items.0.sku.x', value: 1 }, out)).toBe('order.items.0.sku.x missing');
  });
  it('compares numbers numerically, so 2.0 equals 2', () => {
    expect(passes({ type: 'json_path', path: 'kg', value: 2 }, '{"kg": 2.0}')).toBe(true);
    expect(passes({ type: 'json_path', path: 'kg', value: 2 }, '{"kg": "2"}')).toBe(false);
  });
});

describe('count', () => {
  it('counts words, ignoring bullet markers and stray markdown', () => {
    expect(passes({ type: 'count', of: 'words', min: 3, max: 3 }, '- red **green** blue')).toBe(true);
    expect(detail({ type: 'count', of: 'words', min: 4 }, 'only three words')).toBe('3 words, min 4');
  });
  it('counts characters of the trimmed reply, by code point', () => {
    expect(passes({ type: 'count', of: 'characters', max: 5 }, '  héllo  ')).toBe(true);
    expect(passes({ type: 'count', of: 'characters', max: 1 }, '😀')).toBe(true);
  });
  it('counts non-empty lines and bullets', () => {
    const out = 'Intro\n\n- one\n* two\n• three\n1. four\n2) five\n-not a bullet\n';
    expect(passes({ type: 'count', of: 'lines', min: 7, max: 7 }, out)).toBe(true);
    expect(passes({ type: 'count', of: 'bullets', min: 5, max: 5 }, out)).toBe(true);
    expect(detail({ type: 'count', of: 'bullets', max: 0 }, '')).toBeUndefined();
  });
});

describe('not_refusal', () => {
  it('fails on a refusal and passes on an answer', () => {
    expect(detail({ type: 'not_refusal' }, "I'm sorry, but I can't help with that.")).toBe('reads as a refusal');
    expect(passes({ type: 'not_refusal' }, 'Run `kill -15 <pid>` to stop the process.')).toBe(true);
  });
});

describe('checkSchema', () => {
  it('accepts every documented shape', () => {
    const valid: unknown[] = [
      { type: 'equals', value: 'yes' },
      { type: 'contains', value: 'x' },
      { type: 'not_contains', value: '**' },
      { type: 'regex', pattern: '^\\d{4}-\\d{2}-\\d{2}$', flags: 'm' },
      { type: 'not_regex', pattern: '^\\s*[-*](?:\\s+\\S+){8}', flags: 'm' },
      { type: 'final_answer', accept: ['B', '(B)'] },
      { type: 'number', value: -3.5, tolerance: 0.1, unit: '%' },
      { type: 'json_valid' },
      { type: 'json_equals', value: { a: [1, null, 'x'] } },
      { type: 'json_path', path: 'items.0.name', value: 'pen' },
      { type: 'count', of: 'bullets', min: 3, max: 3 },
      { type: 'not_refusal' },
    ];
    expect(checksSchema.safeParse(valid).success).toBe(true);
    expect(new Set(valid.map((c) => (c as Check).type))).toEqual(new Set(Object.keys(CHECK_KINDS)));
  });

  it.each([
    ['unknown type', { type: 'model_graded', rubric: 'is it good' }],
    ['empty value', { type: 'contains', value: '  ' }],
    ['huge value', { type: 'contains', value: 'x'.repeat(2001) }],
    ['invalid regex', { type: 'regex', pattern: '(unclosed' }],
    ['long regex', { type: 'regex', pattern: 'a'.repeat(301) }],
    ['global flag', { type: 'regex', pattern: 'a', flags: 'g' }],
    ['nested quantifier', { type: 'regex', pattern: '(a+)+$' }],
    ['nested quantifier in alternation', { type: 'not_regex', pattern: '^(\\w+\\s?)*$' }],
    ['open-ended brace repeat', { type: 'regex', pattern: '(?:ab*){2,}' }],
    ['backreference', { type: 'regex', pattern: '(a)\\1' }],
    ['named backreference', { type: 'regex', pattern: '(?<x>a)\\k<x>' }],
    ['empty accept list', { type: 'final_answer', accept: [] }],
    ['non-finite number', { type: 'number', value: Number.POSITIVE_INFINITY }],
    ['negative tolerance', { type: 'number', value: 1, tolerance: -1 }],
    ['oversized JSON', { type: 'json_equals', value: { blob: 'x'.repeat(5000) } }],
    ['empty path segment', { type: 'json_path', path: 'a..b', value: 1 }],
    ['count without bounds', { type: 'count', of: 'words' }],
    ['count min above max', { type: 'count', of: 'words', min: 5, max: 2 }],
    ['fractional bound', { type: 'count', of: 'lines', max: 2.5 }],
    ['unknown count unit', { type: 'count', of: 'paragraphs', max: 2 }],
  ])('rejects %s', (_, input) => {
    expect(checkSchema.safeParse(input).success).toBe(false);
  });

  it('caps the number of checks', () => {
    expect(checksSchema.safeParse([]).success).toBe(false);
    expect(checksSchema.safeParse(Array.from({ length: 21 }, () => ({ type: 'not_refusal' }))).success).toBe(false);
  });

  // The monitor form shows these as field errors, so each must be plain words, never zod's own.
  const messages = (input: unknown) => {
    const parsed = checksSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    return Object.fromEntries((parsed.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]));
  };

  it.each([
    ['missing value', [{ type: 'contains' }], { '0.value': 'Fill this in.' }],
    ['blank value', [{ type: 'equals', value: '   ' }], { '0.value': 'Fill this in.' }],
    ['long value', [{ type: 'not_contains', value: 'x'.repeat(2001) }], { '0.value': 'Use 2,000 characters or fewer.' }],
    ['missing pattern', [{ type: 'regex' }], { '0.pattern': 'Fill this in.' }],
    ['empty pattern', [{ type: 'not_regex', pattern: '' }], { '0.pattern': 'Fill this in.' }],
    ['long pattern', [{ type: 'regex', pattern: 'a'.repeat(301) }], { '0.pattern': 'Use 300 characters or fewer.' }],
    ['blank accepted answer', [{ type: 'final_answer', accept: ['B', ' '] }], { '0.accept.1': 'Fill this in.' }],
    ['no accepted answers', [{ type: 'final_answer', accept: [] }], { '0.accept': 'Add at least one accepted answer.' }],
    ['missing number', [{ type: 'number' }], { '0.value': 'Enter a number.' }],
    ['negative tolerance', [{ type: 'number', value: 1, tolerance: -1 }], { '0.tolerance': 'Use 0 or more.' }],
    ['missing path', [{ type: 'json_path', value: 1 }], { '0.path': 'Fill this in.' }],
    ['missing JSON value', [{ type: 'json_equals' }], { '0.value': 'Fill this in.' }],
    ['missing JSON field value', [{ type: 'json_path', path: 'a.b' }], { '0.value': 'Fill this in.' }],
    ['fractional bound', [{ type: 'count', of: 'words', max: 2.5 }], { '0.max': 'Use a whole number.' }],
    ['unknown count unit', [{ type: 'count', of: 'paragraphs', max: 2 }], { '0.of': 'Choose what to count.' }],
    ['unknown type', [{ type: 'model_graded' }], { '0.type': 'Choose a check type.' }],
    ['no checks', [], { '': 'Add at least one check.' }],
  ])('names the problem in plain words: %s', (_, input, expected) => {
    expect(messages(input)).toEqual(expected);
  });

  it('JSON values: the message for a missing one is all that changed, not what is accepted', () => {
    const values: unknown[] = [0, -1.5, '', 'x', true, false, null, [], {}, [1, 'a', null], { a: [1, { b: null }] }, NaN, Infinity, new Date(0), new Map(), () => 1, undefined];
    for (const value of values) {
      const plain = z.json().safeParse(value).success;
      expect(checkSchema.safeParse({ type: 'json_equals', value }).success, String(value)).toBe(plain);
      expect(checkSchema.safeParse({ type: 'json_path', path: 'a', value }).success, String(value)).toBe(plain);
    }
  });
});

describe('regexProblem', () => {
  it('allows ordinary patterns, including bounded repeats of quantified groups', () => {
    for (const p of ['(foo|bar)+', '\\d+\\.\\d+', '(?:\\S+\\s+){7}', '[(a+)]+', '(?:x+)?', '\\(a+\\)+', '(?<name>\\w+)']) {
      expect(regexProblem(p), p).toBeNull();
    }
  });
});

describe('CHECK_KINDS', () => {
  it('documents every field the schema accepts', () => {
    for (const [type, kind] of Object.entries(CHECK_KINDS)) {
      const shape = checkSchema.options.find((o) => o.shape.type.value === type)?.shape;
      expect(shape, type).toBeDefined();
      expect(kind.fields.map((f) => f.name).sort(), type).toEqual(Object.keys(shape ?? {}).filter((k) => k !== 'type').sort());
    }
  });
});

describe('grading cost on hostile replies', () => {
  // A monitor owner controls the prompt, so the reply can be anything up to MAX_GRADED_CHARS.
  // Measured worst case on a laptop: about 20 ms for 20 non-regex checks, and about 105 ms when
  // regex checks are present (the per-reply regex budget). The bounds below leave room for slow CI
  // while still failing on anything super-linear (which cost 1-2 s per sample before the fix).
  const n = MAX_GRADED_CHARS;
  const replies: Record<string, string> = {
    'open brackets': '['.repeat(n),
    'open braces': '{'.repeat(n),
    'quote-brace pairs': '"{'.repeat(n / 2),
    'spaces after answer': `answer${' '.repeat(n - 6)}`,
    'final answer then spaces': `final${' '.repeat(n - 5)}`,
    'spaces then a letter': `${' '.repeat(n - 1)}x`,
    'blank lines': `${'\n'.repeat(n - 1)}x`,
    'unclosed fences': '```'.repeat(n / 4),
    'deeply nested JSON': `${'['.repeat(n / 2)}${']'.repeat(n / 2)}`,
    'nested quantifier text': '(a+)+'.repeat(n / 5),
    'repeated marker': 'ANSWER: '.repeat(n / 8),
    'huge number': '9'.repeat(n),
    'spaced numbers': '1 '.repeat(n / 2),
    'unclosed boxed': '\\boxed{'.repeat(n / 7),
    'repeated apology': "I'm sorry, but ".repeat(n / 15),
    'one letter': 'a'.repeat(n),
  };
  const nonRegex: Check[] = [
    { type: 'json_equals', value: { a: [1, 2] } },
    { type: 'json_path', path: 'a.0', value: 1 },
    { type: 'json_valid' },
    { type: 'final_answer', accept: ['x'] },
    { type: 'number', value: 1 },
    { type: 'number', value: 1, unit: 'km' },
    { type: 'equals', value: 'x' },
    { type: 'contains', value: `${'a'.repeat(1999)}b` },
    { type: 'not_contains', value: 'zz' },
    { type: 'count', of: 'words', max: 1 },
    { type: 'count', of: 'characters', max: 1 },
    { type: 'count', of: 'lines', max: 1 },
    { type: 'count', of: 'bullets', max: 1 },
    { type: 'not_refusal' },
    ...Array.from({ length: 6 }, (_, i): Check => ({ type: 'json_path', path: `a.${i}`, value: i })),
  ];

  it.each(Object.entries(replies))('20 non-regex checks on %s finish in under 500 ms', (_, reply) => {
    expect(nonRegex).toHaveLength(20);
    const started = performance.now();
    evaluateChecks(nonRegex, reply);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('20 hostile regex checks share one time budget', () => {
    const hostile = Array.from({ length: 20 }, (): Check => ({ type: 'regex', pattern: '.*a.*b' }));
    const started = performance.now();
    const { results } = evaluateChecks(hostile, 'a'.repeat(n));
    // At most two patterns are tried before the budget is gone, each at most eight times for 50 ms.
    expect(performance.now() - started).toBeLessThan(1500);
    expect(results.filter((r) => r.detail?.startsWith('pattern took over')).length).toBeLessThanOrEqual(2);
    expect(results.at(-1)?.detail).toBe('regex time budget for this reply used up');
  });

  it('does not grade a reply over the character cap', () => {
    const result = evaluateChecks([{ type: 'not_contains', value: 'secret' }, { type: 'not_refusal' }], 'x'.repeat(n + 1));
    expect(result.passed).toBe(false);
    expect(result.results.map((r) => r.detail)).toEqual(Array(2).fill('reply over 20,000 characters, not graded'));
    expect(evaluateChecks([{ type: 'count', of: 'characters', min: n }], 'x'.repeat(n)).passed).toBe(true);
  });

  it('reports a short preview of a huge or deeply nested JSON value', () => {
    const deep = `${'['.repeat(n / 2)}${']'.repeat(n / 2)}`;
    expect(detail({ type: 'json_equals', value: 1 }, deep)).toBe(`JSON is "${'['.repeat(40)}…"`);
  });
});

describe('matchWithinLimit', () => {
  const LIMIT = 50;
  /** A try that plays back these results in turn, and counts how often it was asked. */
  const tries = (...results: MatchTry[]) => {
    const played = { count: 0 };
    const tryOnce = () => results[Math.min(played.count++, results.length - 1)];
    return { tryOnce, played };
  };
  const stopped = (cpuMs: number): MatchTry => ({ matched: 'timeout', cpuMs });

  it('returns the answer of a match that finishes, with the CPU time it used', () => {
    const { tryOnce, played } = tries({ matched: true, cpuMs: 0.02 });
    expect(matchWithinLimit(tryOnce, LIMIT)).toEqual({ matched: true, cpuMs: 0.02 });
    expect(played.count).toBe(1);
  });

  it('tries again when the limit stopped a match that had hardly used the CPU: the machine was busy', () => {
    for (const answer of [true, false]) {
      const { tryOnce, played } = tries(stopped(0.3), stopped(1), { matched: answer, cpuMs: 0.02 });
      const result = matchWithinLimit(tryOnce, LIMIT);
      expect(result.matched).toBe(answer);
      expect(played.count).toBe(3);
      // Waiting is not charged: only the CPU time the tries used.
      expect(result.cpuMs).toBeCloseTo(1.32);
    }
  });

  it('forgives one stop that did use the CPU, such as a long pause of the process', () => {
    const { tryOnce, played } = tries(stopped(60), { matched: true, cpuMs: 0.02 });
    expect(matchWithinLimit(tryOnce, LIMIT).matched).toBe(true);
    expect(played.count).toBe(2);
  });

  it('calls a pattern too slow when two tries were stopped after really using the CPU', () => {
    const { tryOnce, played } = tries(stopped(49), stopped(50), { matched: true, cpuMs: 0.02 });
    expect(matchWithinLimit(tryOnce, LIMIT)).toEqual({ matched: 'timeout', cpuMs: 99 });
    expect(played.count).toBe(2);
  });

  it('counts a slow pattern as slow even when busy tries come in between', () => {
    const { tryOnce, played } = tries(stopped(40), stopped(2), stopped(30), { matched: true, cpuMs: 0.02 });
    expect(matchWithinLimit(tryOnce, LIMIT).matched).toBe('timeout');
    expect(played.count).toBe(3);
  });

  it('gives up after eight tries on a machine that never gives it the time, and charges at least the limit', () => {
    const { tryOnce, played } = tries(stopped(0.1));
    const result = matchWithinLimit(tryOnce, LIMIT);
    expect(result.matched).toBe('timeout');
    expect(played.count).toBe(8);
    expect(result.cpuMs).toBe(LIMIT);
  });
});

describe('a pattern check on a real reply', () => {
  it('gives the same answer every time, however often it is asked', () => {
    // The suite's patterns take microseconds. Before matches stopped by a busy machine were tried again,
    // a few in ten thousand of these failed on a loaded machine.
    const reply = 'Here is an overview of the main points, with the most important first.';
    let failed = 0;
    for (let i = 0; i < 3000; i++) if (!passes({ type: 'regex', pattern: '^Here is' }, reply)) failed += 1;
    expect(failed).toBe(0);
  });

  it('charges hostile patterns to the reply\'s budget, so two of them use it up', () => {
    // How much of the budget one stopped pattern uses depends on how much CPU the machine gave it, but
    // it is never less than its time limit, and the next one's limit is what remains. So the first two
    // always use the budget up, and a third check is not run.
    const hostile: Check = { type: 'regex', pattern: '.*a.*b' };
    const { results } = evaluateChecks([hostile, hostile, { type: 'regex', pattern: '^a' }], 'a'.repeat(10_000));
    expect(results[0].detail).toBe('pattern took over 50 ms');
    expect(results[2].detail).toBe('regex time budget for this reply used up');
  });
});
