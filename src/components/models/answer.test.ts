import { describe, expect, it } from 'vitest';
import type { ChangeSummary, ModelDetail, ModelStatus } from '@/db/read-models';
import { retiredAnswer } from './answer';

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
