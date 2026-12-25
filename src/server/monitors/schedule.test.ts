import { describe, expect, test } from 'vitest';
import { nextRunAt } from './schedule';

const anchor = new Date('2026-12-01T09:30:00Z');
const at = (iso: string) => new Date(iso);

describe('nextRunAt', () => {
  test('manual monitors have no next run', () => {
    expect(nextRunAt('manual', anchor, at('2026-12-05T00:00:00Z'))).toBeNull();
  });

  test('the next slot is strictly after now, on the grid set by the anchor', () => {
    expect(nextRunAt('hourly', anchor, at('2026-12-01T09:30:00Z'))).toEqual(at('2026-12-01T10:30:00Z'));
    expect(nextRunAt('hourly', anchor, at('2026-12-01T10:44:00Z'))).toEqual(at('2026-12-01T11:30:00Z'));
    expect(nextRunAt('daily', anchor, at('2026-12-01T09:31:00Z'))).toEqual(at('2026-12-02T09:30:00Z'));
    expect(nextRunAt('daily', anchor, at('2026-12-03T23:59:00Z'))).toEqual(at('2026-12-04T09:30:00Z'));
  });

  test('a late worker does not drift the schedule, and missed slots are skipped rather than queued', () => {
    // The 10:30 slot ran 14 minutes late: the next is still 11:30, not 11:44.
    expect(nextRunAt('hourly', anchor, at('2026-12-01T10:44:00Z'))).toEqual(at('2026-12-01T11:30:00Z'));
    // Down for three hours: one run now, then back on the grid.
    expect(nextRunAt('hourly', anchor, at('2026-12-01T14:05:00Z'))).toEqual(at('2026-12-01T14:30:00Z'));
  });
});
