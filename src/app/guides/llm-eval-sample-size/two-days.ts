/**
 * The sample-size guide's live table: for one model, its pass rate on the two most recent days that were
 * scored. Pure, so the rules can be tested without a database.
 */
import type { MetricPoint } from '@/db/read-models';

/**
 * A day counts when it was scored: it has valid answers and was not marked insufficient (too few valid
 * answers, a day the detector skips). The model page counts calibration days by the same rule.
 */
export const isScoredDay = (p: Pick<MetricPoint, 'state' | 'n'>) => p.state !== 'insufficient' && p.n > 0;

/** The two most recent scored days. With only one, it is `later` and `earlier` is null; with none, both are null. */
export function lastTwoScoredDays<T extends Pick<MetricPoint, 'day' | 'state' | 'n'>>(points: readonly T[]): { earlier: T | null; later: T | null } {
  const scored = points.filter(isScoredDay).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return { earlier: scored.length > 1 ? scored[scored.length - 2] : null, later: scored.at(-1) ?? null };
}
