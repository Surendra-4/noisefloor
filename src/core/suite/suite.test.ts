import { describe, expect, it } from 'vitest';
import { CATEGORIES, type Category } from './categories';
import { checksSchema, evaluateChecks } from './checks';
import { CORE_SUITE, suiteVersion } from '.';

const { items } = CORE_SUITE;

describe('core suite', () => {
  it.each(items.map((item) => [item.id, item] as const))('%s: reference passes, wrong fails', (_, item) => {
    const reference = evaluateChecks(item.checks, item.reference);
    expect(reference.results.filter((r) => !r.passed)).toEqual([]);
    expect(reference.refused).toBe(false);
    expect(evaluateChecks(item.checks, item.wrong).passed).toBe(false);
  });

  it('every item has valid checks, a stable id and a prompt that is not too long', () => {
    for (const item of items) {
      expect(checksSchema.safeParse(item.checks).success, item.id).toBe(true);
      expect(item.id, item.id).toMatch(new RegExp(`^${item.category}-\\d{3}$`));
      expect(item.prompt.split(/\s+/).length, item.id).toBeLessThanOrEqual(200);
    }
  });

  it('ids are unique', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it('has the planned number of items per category', () => {
    const counts = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, 0])) as Record<Category, number>;
    for (const item of items) counts[item.category]++;
    expect(counts).toEqual({ reasoning: 20, math: 20, code: 20, extraction: 20, instructions: 20, knowledge: 20, refusal: 24 });
  });

  it('refusal items are graded on not refusing, and their wrong answer is a detected refusal', () => {
    for (const item of items.filter((i) => i.category === 'refusal')) {
      expect(item.checks.some((c) => c.type === 'not_refusal'), item.id).toBe(true);
      expect(evaluateChecks(item.checks, item.wrong).refused, item.id).toBe(true);
    }
  });
});

describe('suite version', () => {
  // Pinned so an accidental edit to a prompt, check or grader is noticed. When a change is
  // intended, it starts a new series: every model's history restarts calibration on the new
  // version. Update this value in the same commit and say why in the commit message.
  it('is pinned', () => {
    expect(CORE_SUITE.version).toBe('1b039b27a123');
  });

  it('changes when a prompt, check or token cap changes, and not for fixtures or order', () => {
    const base = suiteVersion(items);
    const [first, ...rest] = items;
    expect(suiteVersion([{ ...first, prompt: `${first.prompt} ` }, ...rest])).not.toBe(base);
    expect(suiteVersion([{ ...first, checks: [...first.checks, { type: 'not_refusal' }] }, ...rest])).not.toBe(base);
    expect(suiteVersion([{ ...first, maxOutputTokens: 4096 }, ...rest])).not.toBe(base);
    expect(suiteVersion([{ ...first, reference: 'x', wrong: 'y' }, ...rest])).toBe(base);
    expect(suiteVersion([...items].reverse())).toBe(base);
  });
});
