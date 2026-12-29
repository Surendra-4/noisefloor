import 'server-only';
import { and, desc, eq, gte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorRuns, type monitors } from '@/db/schema';
import { monitorDetectConfig, monitorSensitivity, runConfig } from '@/config/monitoring';
import { thresholdsForBudget } from '@/core/stats/cusum';
import { detectStream, type DetectedEvent, type Period, type PeriodResult } from '@/core/stats/detector';

/*
 * How a monitor's runs are put to the change detector. A run uses it to judge itself, and the monitor
 * page uses it to show what the latest run was judged against, so the two always mean the same runs.
 */

type Sensitivity = (typeof monitors.$inferSelect)['sensitivity'];
export type RunCounts = NonNullable<(typeof monitorRuns.$inferSelect)['counts']>;

/** A run with too few valid samples is a gap for the detector, not a measurement. */
export const toPeriod = (id: string, run: RunCounts | null): Period =>
  run && run.valid > 0 && run.valid >= runConfig.minValidShare * run.planned ? { id, obs: { kind: 'rate', counts: run.items } } : { id, obs: { kind: 'missing' } };

/** The completed runs the detector reads: the most recent `limit` since the baseline reset, oldest first. */
export async function completedRuns(db: Db, monitor: { id: string; baselineResetAt: Date | null }, limit: number) {
  const rows = await db
    .select({ id: monitorRuns.id, startedAt: monitorRuns.startedAt, counts: monitorRuns.counts, servedModel: monitorRuns.servedModel })
    .from(monitorRuns)
    .where(
      and(
        eq(monitorRuns.monitorId, monitor.id),
        eq(monitorRuns.status, 'complete'),
        gte(monitorRuns.startedAt, monitor.baselineResetAt ?? new Date(0)),
      ),
    )
    .orderBy(desc(monitorRuns.startedAt))
    .limit(limit);
  return rows.reverse();
}

/** The detector over a monitor's runs, at the thresholds its sensitivity asks for. */
export function detectRuns(sensitivity: Sensitivity, periods: Period[]) {
  const { k, watchShare, minBaseline, maxBaseline, periodsPerBudget } = monitorDetectConfig;
  const { h, anomalyZ } = thresholdsForBudget({
    streams: 1,
    periodsPerYear: periodsPerBudget,
    falseAlarmsPerYear: monitorSensitivity[sensitivity],
    k,
  });
  return detectStream(periods, { k, h, anomalyZ, watchShare, minBaseline, maxBaseline });
}

/**
 * The runs that make up the detector's baseline after `periods`, in the order they joined it: what the
 * next run is compared with. The detector does not list them, so this follows its rules (see
 * `detectStream`), and a test holds the two together:
 * - a run with too few valid samples is left out;
 * - a calibrating run joins at once;
 * - a later run joins when the monitor is not left "watching"; otherwise it waits for a run that ends
 *   the watching. A run flagged as a one-run anomaly never joins;
 * - a confirmed change starts the baseline again from the runs since the change began;
 * - only the last `maxBaseline` runs are kept.
 */
export function baselineRunIds(periods: PeriodResult[], events: DetectedEvent[]): string[] {
  const onsetOf = new Map(events.filter((e) => e.kind === 'shift').map((e) => [e.detectedId, e.onsetId]));
  const valid: string[] = [];
  let joined: string[] = [];
  let waiting: string[] = [];
  for (const p of periods) {
    if (p.state === 'insufficient') continue;
    valid.push(p.id);
    if (p.state === 'alarm') {
      joined = valid.slice(valid.indexOf(onsetOf.get(p.id)!));
      waiting = [];
    } else if (p.state === 'calibrating') {
      joined.push(p.id);
    } else {
      if (!p.anomaly) waiting.push(p.id);
      if (p.state === 'stable') {
        joined.push(...waiting);
        waiting = [];
      }
    }
    joined = joined.slice(-monitorDetectConfig.maxBaseline);
  }
  return joined;
}

type Tally = { n: number; k: number };

/**
 * What a monitor holds as normal.
 * - `runCount`: the runs in the baseline the next run will be compared with.
 * - `comparedWith`: passes and valid samples per prompt over the baseline that `reading` was compared
 *   with, or null when it was compared with none or they cannot be named. Their rate over all prompts
 *   is the reading's stored baseline; for a run that confirmed a change, the level before the change.
 */
export function monitorBaseline(
  sensitivity: Sensitivity,
  runs: Array<{ id: string; counts: RunCounts | null }>,
  reading: { id: string; baseline: number | null } | null,
): { runCount: number; comparedWith: Map<string, Tally> | null } {
  const periods = runs.map((r) => toPeriod(r.id, r.counts));
  const current = detectRuns(sensitivity, periods);
  const runCount = baselineRunIds(current.periods, current.events).length;
  const at = reading ? runs.findIndex((r) => r.id === reading.id) : -1;
  if (reading?.baseline == null || at < 0) return { runCount, comparedWith: null };

  // The reading's stored baseline was worked out at the sensitivity in force when it ran, which may
  // have been changed since: take the one that gives that figure.
  const same = (d: typeof current) => Math.abs((d.periods[at].baseline ?? -1) - reading.baseline!) < 1e-9;
  const then = same(current) ? current : (Object.keys(monitorSensitivity) as Sensitivity[]).map((s) => detectRuns(s, periods)).find(same);
  // No sensitivity gives the stored figure (the detector's settings changed since that run): the runs
  // behind it cannot be named, and other runs would not add up to it.
  if (!then) return { runCount, comparedWith: null };
  const members = new Set(baselineRunIds(then.periods.slice(0, at), then.events));
  // A run that confirmed a change was judged against the runs before the change began. Runs made since
  // may have joined the baseline before the change was seen; the event's "before" leaves them out, and
  // so does this, so that the prompts add up to the level the event and the alert give.
  const confirmed = then.events.find((e) => e.kind === 'shift' && e.detectedId === reading.id);
  const onset = confirmed ? runs.findIndex((r) => r.id === confirmed.onsetId) : -1;
  if (onset >= 0) for (const r of runs.slice(onset)) members.delete(r.id);

  const comparedWith = new Map<string, Tally>();
  for (const r of runs) {
    if (!members.has(r.id)) continue;
    for (const [promptId, c] of Object.entries(r.counts?.items ?? {})) {
      const t = comparedWith.get(promptId) ?? { n: 0, k: 0 };
      comparedWith.set(promptId, { n: t.n + c.n, k: t.k + c.k });
    }
  }
  return { runCount, comparedWith };
}
