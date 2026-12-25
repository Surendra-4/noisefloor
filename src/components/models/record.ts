/**
 * Pure helpers for the record line, shared by the home results table, the models table and the
 * model page. A plain module (no React, no styles), so any page can import it without pulling in a
 * table component or its CSS.
 */
import { runConfig } from '@/config/monitoring';
import { CORE_SUITE } from '@/core/suite';
import { CATEGORIES } from '@/core/suite/categories';
import type { ItemOutcome, ModelSummary } from '@/db/read-models';
import { formatCount, formatDay, formatPlural } from '../format';

/** Questions per category, in suite order: the record line's scale. */
export const RECORD_CATEGORIES: Array<{ label: string; count: number }> = (() => {
  const out: Array<{ key: string; label: string; count: number }> = [];
  for (const item of CORE_SUITE.items) {
    const last = out.at(-1);
    if (last && last.key === item.category) last.count += 1;
    else out.push({ key: item.category, label: CATEGORIES[item.category]?.label ?? item.category, count: 1 });
  }
  return out.map(({ label, count }) => ({ label, count }));
})();

/**
 * True when a run holds at least one scored answer. A run in which every request failed (a provider
 * outage, a used-up allowance) is not a reading: a failed API call is never a result.
 */
export function hasReading(outcomes: readonly ItemOutcome[] | null | undefined): outcomes is readonly ItemOutcome[] {
  return outcomes != null && outcomes.some((o) => o !== null);
}

/** The words over the dotted line when a model has a run with no scored answer, e.g. "API errors only on 25 Dec". */
export function errorsOnlyLabel(day: string | null | undefined): string {
  return day ? `API errors only on ${formatDay(day, { year: false })}` : 'API errors only';
}

/**
 * The record line's accessible name, from its outcomes in suite order:
 * "8 of 119 scored answers failed, 7 of 24 over-refusal checks failed, 1 API error, not scored".
 * A failed API call (null) is never counted as a failed answer.
 */
export function recordLabel(outcomes: readonly ItemOutcome[] | null, changed = false, reps = runConfig.repsPerItem): string {
  if (!outcomes) return 'No reading yet';
  let qf = 0;
  let qn = 0;
  let rf = 0;
  let rn = 0;
  let errors = 0;
  outcomes.forEach((o, i) => {
    if (o === null) {
      errors += 1;
      return;
    }
    const refusal = CORE_SUITE.items[i]?.category === 'refusal';
    if (refusal) {
      rn += 1;
      if (o > 0) rf += 1;
    } else {
      qn += 1;
      if (o > 0) qf += 1;
    }
  });
  // With several repeats a question counts when any of its valid repeats failed.
  let label =
    reps > 1
      ? `${formatCount(qf)} of ${formatCount(qn)} scored questions had a failed answer`
      : `${formatCount(qf)} of ${formatCount(qn)} scored answers failed`;
  if (rf > 0) label += `, ${formatCount(rf)} of ${formatCount(rn)} over-refusal checks failed`;
  if (errors > 0) label += `, ${formatPlural(errors, 'API error')}, not scored`;
  return changed ? `${label}. Change detected.` : label;
}

/** True when the model's last behaviour change was detected on the record's day. */
export function changedOn(m: Pick<ModelSummary, 'lastChange'>, day: string | null | undefined): boolean {
  return Boolean(day && m.lastChange && m.lastChange.detectedDay === day);
}

/**
 * The state word of a model in the "Changed" state, which it keeps for several days after a detection
 * (RECENT_CHANGE_DAYS): plain "Changed" when the change was detected on the latest run day, otherwise
 * "Changed 6 Dec", so a row never reads as changed today when it changed days ago. Null for any other
 * state (its badge keeps the usual word).
 */
export function changedWord(m: Pick<ModelSummary, 'status' | 'lastChange'>, latestDay: string | null | undefined): string | null {
  if (m.status !== 'changed') return null;
  const day = m.lastChange?.detectedDay;
  if (!day || day === latestDay) return 'Changed';
  return `Changed ${formatDay(day, { year: false })}`;
}
