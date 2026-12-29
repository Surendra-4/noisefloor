/**
 * A change page's chart covers the weeks around one change, and another change can fall inside them: its
 * baseline then moves for a reason the page's own numbers do not give. Those changes are marked on the chart
 * and named above it.
 */
import Link from 'next/link';
import { Fragment } from 'react';
import type { ChangeSummary, MetricPoint } from '@/db/read-models';
import { formatDay } from '../format';
import { changeTitle } from './describe';

/**
 * The model's other sustained shifts and alias re-points on this chart: same metric, detected inside the
 * plotted days, and not among those the chart already marks. Oldest first.
 */
export function otherChangesOnChart(
  modelChanges: readonly ChangeSummary[],
  change: Pick<ChangeSummary, 'id' | 'metric'>,
  series: ReadonlyArray<Pick<MetricPoint, 'day'>>,
  marked: ReadonlyArray<Pick<ChangeSummary, 'id'>> = [],
): ChangeSummary[] {
  const first = series[0]?.day;
  const last = series.at(-1)?.day;
  if (!first || !last) return [];
  const known = new Set([change.id, ...marked.map((m) => m.id)]);
  return modelChanges
    .filter((c) => c.kind !== 'anomaly' && c.metric === change.metric && !known.has(c.id) && c.detectedDay >= first && c.detectedDay <= last)
    .sort((a, b) => a.detectedDay.localeCompare(b.detectedDay));
}

/**
 * The chart section's introduction: each other change, named and linked, and, when a shift among them has
 * days plotted after it, why the baseline moves there. Nothing when there is no other change.
 */
export function OtherChangesNote({
  change,
  others,
  lastDay,
}: {
  change: Pick<ChangeSummary, 'detectedDay'>;
  others: readonly ChangeSummary[];
  /** The last day the chart plots. */
  lastDay: string | undefined;
}) {
  if (others.length === 0) return null;
  const [only] = others;
  const lead =
    others.length > 1
      ? 'other changes'
      : only.detectedDay > change.detectedDay
        ? 'a later change'
        : only.detectedDay < change.detectedDay
          ? 'an earlier change'
          : 'another change';
  const moves = others.filter((c) => c.kind === 'shift' && lastDay !== undefined && c.detectedDay < lastDay);
  return (
    <p className="section-intro">
      The chart also marks {lead}:{' '}
      {others.map((c, i) => (
        <Fragment key={c.id}>
          {i > 0 ? '; ' : null}
          <Link href={`/changes/${c.id}`}>{changeTitle(c)}</Link>, flagged {formatDay(c.detectedDay)}
        </Fragment>
      ))}
      .
      {moves.length > 0
        ? ` A sustained shift starts a new baseline, so the baseline line moves after ${moves.map((c) => formatDay(c.detectedDay)).join(' and ')}.`
        : null}
    </p>
  );
}
