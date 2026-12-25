/**
 * What a monitor's runs and events add up to, in the site's state words and in one plain sentence.
 * Pure functions over the read shapes from src/server/monitors/queries.ts.
 */
import { monitorDetectConfig } from '@/config/monitoring';
import type { ModelStatus } from '@/db/read-models';
import type { ServedModelDetail } from '@/server/monitors/alerts';
import type { MonitorEvent, RunPoint } from '@/server/monitors/queries';
import { formatPercent, formatPlural } from '../format';

/** A change in the model's behaviour (as opposed to a one-run blip or a failed run). */
const isChange = (kind: MonitorEvent['kind']) => kind === 'shift' || kind === 'served_model';
/** How long a change keeps a monitor marked "Changed", matching the public pages and the list's flag. */
const CHANGED_FOR_DAYS = 7;
const CHANGED_FOR_MS = CHANGED_FOR_DAYS * 24 * 3_600_000;

/** What each state means for a monitor, in one plain sentence (the public pages' meanings speak of days). */
export const MONITOR_STATE_MEANINGS: Record<ModelStatus, string> = {
  stable: 'No change detected beyond normal run-to-run variation.',
  watching: 'Recent runs are unusual but have not reached the alert threshold.',
  changed: `A change in behaviour (a sustained shift in pass rate, or a different model answering) was flagged in the last ${CHANGED_FOR_DAYS} days.`,
  calibrating: 'Still learning normal run-to-run variation; no change can be flagged yet.',
  no_data: 'No run has finished yet.',
};

/**
 * The badge for each kind of monitor event. Shapes and tones match the public change kinds; the words
 * speak of runs, since a monitor can run every hour ("One-run", where a public model says "One-day").
 */
export const MONITOR_EVENT_BADGES: Record<
  Exclude<MonitorEvent['kind'], 'run_failed'>,
  { word: string; tone: 'changed' | 'watch'; shape: 'triangle' | 'hexagon' | 'spike'; meaning: string }
> = {
  shift: { word: 'Shift', tone: 'changed', shape: 'triangle', meaning: 'A sustained move in the pass rate.' },
  served_model: { word: 'Re-pointed', tone: 'changed', shape: 'hexagon', meaning: 'A different model answered your requests.' },
  anomaly: { word: 'One-run', tone: 'watch', shape: 'spike', meaning: 'A single run far outside normal variation.' },
};

/** The newest completed run with a usable reading. */
export function latestReading(runs: RunPoint[]): RunPoint | null {
  for (let i = runs.length - 1; i >= 0; i--) {
    const r = runs[i];
    if (r.status === 'complete' && r.passRate !== null && r.state !== 'insufficient') return r;
  }
  return null;
}

export function monitorStatus(runs: RunPoint[], events: MonitorEvent[], now: number): ModelStatus {
  const latest = latestReading(runs);
  if (!latest) return 'no_data';
  if (latest.state === 'alarm' || events.some((e) => isChange(e.kind) && now - e.createdAt < CHANGED_FOR_MS)) return 'changed';
  if (latest.state === 'calibrating') return 'calibrating';
  if (latest.state === 'watching') return 'watching';
  return 'stable';
}

/** Completed runs after the run that raised `event`, or after the start when there is none. */
function completedAfter(runs: RunPoint[], runId: string | null): number {
  const from = runId === null ? 0 : runs.findIndex((r) => r.id === runId) + 1;
  return runs.slice(from).filter((r) => r.status === 'complete').length;
}

/** Newest change event; `events` is newest first. */
const lastChange = (events: MonitorEvent[]) => events.find((e) => isChange(e.kind)) ?? null;

/** Completed runs since the last detected change (all completed runs when there was none). */
export function runsSinceChange(runs: RunPoint[], events: MonitorEvent[]): number {
  return completedAfter(runs, lastChange(events)?.runId ?? null);
}

/** Completed runs since the baseline was last reset; calibration needs `monitorDetectConfig.minBaseline` of them. */
export function calibrationRuns(runs: RunPoint[], baselineResetAt: number | null): number {
  return runs.filter((r) => r.status === 'complete' && r.startedAt >= (baselineResetAt ?? 0)).length;
}

const ago = (n: number) => (n === 0 ? 'on the latest run' : `${formatPlural(n, 'run')} ago`);

/** The monitor's answer in one sentence. */
export function headline(
  status: ModelStatus,
  { runs, events, baselineResetAt }: { runs: RunPoint[]; events: MonitorEvent[]; baselineResetAt: number | null },
): string {
  const latest = latestReading(runs);
  if (status === 'no_data') {
    return runs.length === 0 ? 'Not run yet.' : `No run has finished yet: ${runs.length === 1 ? 'the only run' : `all ${formatPlural(runs.length, 'run')}`} failed.`;
  }
  if (status === 'changed') {
    const change = lastChange(events);
    const since = ago(completedAfter(runs, change?.runId ?? null));
    if (change?.kind === 'served_model') {
      const d = change.detail as ServedModelDetail | null;
      return `The provider started answering with a different model${d?.before && d.after ? ` (${d.before} → ${d.after})` : ''}, flagged ${since}.`;
    }
    if (change && change.before !== null && change.after !== null) {
      return `Pass rate ${change.after < change.before ? 'fell' : 'rose'} from ${formatPercent(change.before, 0)} to ${formatPercent(change.after, 0)}, flagged ${since}.`;
    }
    return 'Pass rate moved beyond normal run-to-run variation on the latest run.';
  }
  if (status === 'calibrating') {
    const done = Math.min(calibrationRuns(runs, baselineResetAt), monitorDetectConfig.minBaseline - 1);
    return `Still learning what normal looks like: ${done} of ${monitorDetectConfig.minBaseline} runs done.`;
  }
  if (status === 'watching' && latest?.baseline != null) {
    return `Pass rate ${formatPercent(latest.passRate, 0)} is drifting from its usual ${formatPercent(latest.baseline, 0)}, not yet past the alert threshold.`;
  }
  return `No change detected in ${formatPlural(runsSinceChange(runs, events), 'run')}.`;
}
