import { describe, expect, it } from 'vitest';
import { CORE_SUITE } from '@/core/suite';
import type { ItemOutcome } from '@/db/read-models';
import { changedOn, changedWord, errorsOnlyLabel, hasReading, RECORD_CATEGORIES, recordLabel } from './record';

const at = (category: string) => CORE_SUITE.items.findIndex((item) => item.category === category);
const refusals = CORE_SUITE.items.filter((item) => item.category === 'refusal').length;

describe('recordLabel', () => {
  it('counts failed answers, over-refusal checks and API errors apart; an API error is never a failure', () => {
    const outcomes: ItemOutcome[] = CORE_SUITE.items.map(() => 0);
    outcomes[at('math')] = 1;
    outcomes[at('refusal')] = 1;
    outcomes[at('code')] = null;
    const scored = CORE_SUITE.items.length - refusals - 1;
    expect(recordLabel(outcomes, false, 1)).toBe(
      `1 of ${scored} scored answers failed, 1 of ${refusals} over-refusal checks failed, 1 API error, not scored`,
    );
  });

  it('adds a detected change, and says when there is no reading', () => {
    expect(recordLabel(CORE_SUITE.items.map(() => 0), true, 1)).toMatch(/^0 of \d+ scored answers failed\. Change detected\.$/);
    expect(recordLabel(null)).toBe('No reading yet');
  });

  it('counts questions rather than answers when there are several repeats', () => {
    const outcomes: ItemOutcome[] = CORE_SUITE.items.map(() => 0);
    outcomes[at('math')] = 1 / 3;
    expect(recordLabel(outcomes, false, 3)).toBe(`1 of ${CORE_SUITE.items.length - refusals} scored questions had a failed answer`);
  });
});

describe('changedOn', () => {
  const model = { lastChange: { detectedDay: '2026-12-24' } } as Parameters<typeof changedOn>[0];

  it('is true only when the last change was detected on the record day', () => {
    expect(changedOn(model, '2026-12-24')).toBe(true);
    expect(changedOn(model, '2026-12-23')).toBe(false);
    expect(changedOn(model, null)).toBe(false);
    expect(changedOn({ lastChange: null }, '2026-12-24')).toBe(false);
  });
});

describe('changedWord', () => {
  const changed = (detectedDay: string) => ({ status: 'changed', lastChange: { detectedDay } }) as Parameters<typeof changedWord>[0];

  it('says plain "Changed" when the change was detected on the latest run day', () => {
    expect(changedWord(changed('2026-12-24'), '2026-12-24')).toBe('Changed');
  });

  it('says when, without the year, for a change detected on an earlier day', () => {
    expect(changedWord(changed('2026-12-06'), '2026-12-10')).toBe('Changed 6 Dec');
    expect(changedWord(changed('2026-12-18'), '2026-12-24')).toBe('Changed 18 Dec');
    // No latest run day to compare with: the date is still given.
    expect(changedWord(changed('2026-12-18'), null)).toBe('Changed 18 Dec');
  });

  it('leaves every other state to its usual word', () => {
    expect(changedWord({ status: 'stable', lastChange: { detectedDay: '2026-12-06' } } as Parameters<typeof changedWord>[0], '2026-12-24')).toBeNull();
    expect(changedWord({ status: 'calibrating', lastChange: null }, '2026-12-24')).toBeNull();
  });
});

describe('RECORD_CATEGORIES', () => {
  it('covers every suite question once, in suite order', () => {
    expect(RECORD_CATEGORIES.reduce((sum, c) => sum + c.count, 0)).toBe(CORE_SUITE.items.length);
    expect(RECORD_CATEGORIES[0].count).toBe(CORE_SUITE.items.findIndex((item) => item.category !== CORE_SUITE.items[0].category));
  });
});

describe('hasReading', () => {
  it('is false for no run and for a run in which every request failed', () => {
    expect(hasReading(null)).toBe(false);
    expect(hasReading(undefined)).toBe(false);
    expect(hasReading(CORE_SUITE.items.map(() => null))).toBe(false);
  });

  it('is true as soon as one answer was scored, passed or failed', () => {
    const outcomes: ItemOutcome[] = CORE_SUITE.items.map(() => null);
    outcomes[0] = 0;
    expect(hasReading(outcomes)).toBe(true);
    outcomes[0] = 1;
    expect(hasReading(outcomes)).toBe(true);
  });
});

describe('errorsOnlyLabel', () => {
  it('names the day without the year, or no day when it is unknown', () => {
    expect(errorsOnlyLabel('2026-12-25')).toBe('API errors only on 25 Dec');
    expect(errorsOnlyLabel(null)).toBe('API errors only');
  });
});
