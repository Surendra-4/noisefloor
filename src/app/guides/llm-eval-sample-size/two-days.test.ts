import { describe, expect, it } from 'vitest';
import type { StreamState } from '@/db/read-models';
import { lastTwoScoredDays } from './two-days';

const point = (day: string, n = 120, state: StreamState = 'calibrating') => ({ day, n, state, value: 0.9 });

describe('lastTwoScoredDays', () => {
  it('takes the two most recent scored days, oldest first', () => {
    const { earlier, later } = lastTwoScoredDays([point('2026-12-22'), point('2026-12-24'), point('2026-12-23')]);
    expect([earlier?.day, later?.day]).toEqual(['2026-12-23', '2026-12-24']);
  });

  it('skips days marked insufficient and days with no valid answers', () => {
    const { earlier, later } = lastTwoScoredDays([point('2026-12-22'), point('2026-12-23'), point('2026-12-24', 78, 'insufficient'), point('2026-12-25', 0, 'stable')]);
    expect([earlier?.day, later?.day]).toEqual(['2026-12-22', '2026-12-23']);
  });

  it('shows what exists for a model with one scored day', () => {
    expect(lastTwoScoredDays([point('2026-12-24')])).toEqual({ earlier: null, later: point('2026-12-24') });
  });

  it('gives nothing, not a zero, for a model with no scored day', () => {
    expect(lastTwoScoredDays([])).toEqual({ earlier: null, later: null });
    expect(lastTwoScoredDays([point('2026-12-24', 80, 'insufficient')])).toEqual({ earlier: null, later: null });
  });
});
