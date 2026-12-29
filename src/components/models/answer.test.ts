import { describe, expect, it } from 'vitest';
import type { ChangeSummary, ModelDetail, ModelStatus } from '@/db/read-models';
import { counterPhrase, dayCounter, modelAnswer, retiredAnswer } from './answer';
import { daysCell } from './ModelsTable';

/** A model no longer in the daily run, with only what the retired answer reads. */
const retired = (status: ModelStatus, lastDay: string | null, flagged = 0) =>
  ({
    summary: { active: false, status, lastDay },
    changes: Array.from({ length: flagged }, (_, i) => ({ id: `c${i}` }) as ChangeSummary),
  }) as unknown as ModelDetail;

describe('retiredAnswer', () => {
  it('says nothing can be flagged after the last run, and how many changes were flagged before it', () => {
    expect(retiredAnswer(retired('stable', '2026-12-20'))).toEqual({
      headline: 'No longer tested: nothing can be flagged after its last run on 20 Dec 2026.',
      detail: ['Dropped from the daily run. The readings below stop at its last run.', 'Nothing was flagged while it was tracked.'],
    });
    expect(retiredAnswer(retired('changed', '2026-12-20', 1)).detail[1]).toBe('Flagged while it was tracked: 1 event, listed under Flagged changes.');
    expect(retiredAnswer(retired('watching', '2026-12-20', 3)).detail[1]).toBe('Flagged while it was tracked: 3 events, listed under Flagged changes.');
  });

  it('a model that left during calibration could never be flagged', () => {
    expect(retiredAnswer(retired('calibrating', '2026-12-20', 2)).detail[1]).toBe('It left before calibration finished, so no change could be flagged for it.');
  });

  it('a model with no run at all names no day', () => {
    expect(retiredAnswer(retired('no_data', null)).headline).toBe('No longer tested: nothing can be flagged after it left the daily run.');
  });
});

/** A tracked model with nothing flagged, first run on `firstDay`, as the read queries count it. */
const unflagged = (firstDay: string, lastDay: string) => ({
  firstDay,
  lastDay,
  daysSinceChange: Math.round((Date.parse(lastDay) - Date.parse(firstDay)) / 86_400_000),
  neverChanged: true,
  lastChange: null,
});

const changed = (daysSinceChange: number) => ({ firstDay: '2026-10-10', lastDay: '2026-12-28', daysSinceChange, neverChanged: false });

describe('dayCounter', () => {
  it('counts the days tracked as the models table does, from the first day on', () => {
    for (const [first, last, days, words] of [
      ['2026-12-28', '2026-12-28', 1, '1 day'],
      ['2026-12-27', '2026-12-28', 2, '2 days'],
      ['2026-10-10', '2026-12-28', 80, '80 days'],
    ] as const) {
      const model = unflagged(first, last);
      expect(dayCounter(model)).toEqual({
        value: days,
        caption: `${days === 1 ? 'day' : 'days'} tracked, no change`,
        label: `${words} tracked with no change in behaviour detected.`,
      });
      expect(daysCell(model).note).toBe(`tracked ${words}`);
      expect(counterPhrase({ summary: model } as unknown as ModelDetail)).toBe(`in ${words} of tracking`);
    }
  });

  it('counts days since a change from 0 on the day itself, with "day" only for 1', () => {
    expect(dayCounter(changed(0))).toMatchObject({ value: 0, caption: 'days since last change' });
    expect(dayCounter(changed(1))).toEqual({ value: 1, caption: 'day since last change', label: '1 day since the last detected change in behaviour.' });
    expect(dayCounter(changed(3))).toMatchObject({ value: 3, caption: 'days since last change' });
  });

  it('has nothing to show before the first run', () => {
    expect(dayCounter({ firstDay: null, lastDay: null, daysSinceChange: null, neverChanged: false })).toBeNull();
  });
});

describe('modelAnswer while calibrating', () => {
  const calibrating = (valid: number) =>
    ({ summary: { status: 'calibrating' }, series: { quality: Array.from({ length: valid }, () => ({ state: 'calibrating' })) } }) as unknown as ModelDetail;

  it('agrees with the number of valid days measured', () => {
    expect(modelAnswer(calibrating(1)).detail[0]).toContain('1 of the 7 valid days it needs is measured.');
    expect(modelAnswer(calibrating(2)).detail[0]).toContain('2 of the 7 valid days it needs are measured.');
  });
});
