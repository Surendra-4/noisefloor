/**
 * What a monitor's runs and events add up to, in the site's state words and in one plain sentence.
 * Pure functions over the read shapes from src/server/monitors/queries.ts.
 */
import { monitorDetectConfig } from '@/config/monitoring';
import type { ModelStatus } from '@/db/read-models';
import type { ServedModelDetail } from '@/server/monitors/alerts';
import type { MonitorEvent, RunPoint } from '@/server/monitors/queries';
import { formatDay, formatPercent, formatPlural, pluralWord } from '../format';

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

/** The newest usable reading of a run started since the baseline reset (of any run, when there was none). */
export function readingSince(runs: RunPoint[], baselineResetAt: number | null): RunPoint | null {
  return latestReading(runs.filter((r) => r.startedAt >= (baselineResetAt ?? 0)));
}

/** Changes flagged by runs started since the baseline reset, newest first: a reset accepts what came before as normal. */
function changesSince(runs: RunPoint[], events: MonitorEvent[], baselineResetAt: number | null): MonitorEvent[] {
  const startedAt = new Map(runs.map((r) => [r.id, r.startedAt]));
  return events.filter((e) => isChange(e.kind) && (startedAt.get(e.runId) ?? e.createdAt) >= (baselineResetAt ?? 0));
}

export function monitorStatus(runs: RunPoint[], events: MonitorEvent[], now: number, baselineResetAt: number | null): ModelStatus {
  if (!latestReading(runs)) return 'no_data';
  const latest = readingSince(runs, baselineResetAt);
  // Reset, with no run finished since: the baseline is being learned again.
  if (!latest) return 'calibrating';
  if (latest.state === 'alarm' || changesSince(runs, events, baselineResetAt).some((e) => now - e.createdAt < CHANGED_FOR_MS)) return 'changed';
  if (latest.state === 'calibrating') return 'calibrating';
  if (latest.state === 'watching') return 'watching';
  return 'stable';
}

/** Newest change event; `events` is newest first. */
const lastChange = (events: MonitorEvent[]) => events.find((e) => isChange(e.kind)) ?? null;

/** The caption beside the header's count of runs; the header prints the number itself. */
export function counterCaption(count: number, everChanged: boolean): string {
  const noun = pluralWord(count, 'run');
  return everChanged ? `${noun} since last change` : `${noun}, no change`;
}

interface Learning {
  runs: RunPoint[];
  events: MonitorEvent[];
  baselineResetAt: number | null;
  /** Runs in the baseline the next run will be compared with (`MonitorDetail.baselineRunCount`). */
  baselineRunCount: number;
  /** Completed runs since the last detected change, over every run (`MonitorDetail.runTotals`). */
  runTotals: { completedSinceChange: number };
}

/** What set the present baseline going: a confirmed change, a reset, or else the monitor's first runs. */
function baselineStart({ runs, events, baselineResetAt }: Learning): 'change' | 'reset' | 'first' {
  if (changesSince(runs, events, baselineResetAt).some((e) => e.kind === 'shift')) return 'change';
  return baselineResetAt === null ? 'first' : 'reset';
}

/** The "Baseline" figure: the level the latest run was compared with, or else how far the next one has got. */
export function baselineFigure(learning: Learning): { level: number | null; note: string } {
  const { runs, events, baselineResetAt, baselineRunCount } = learning;
  const latest = readingSince(runs, baselineResetAt);
  const reset = baselineResetAt === null ? '' : ` since the reset on ${formatDay(baselineResetAt)}`;
  // The run that confirmed a change is shown against the level before the change began, as its event and
  // its alert are. The figure stored with the run can be lower or higher: changed runs made before the
  // change was seen had joined the baseline by then.
  const before = latest ? (events.find((e) => e.kind === 'shift' && e.runId === latest.id)?.before ?? null) : null;
  if (before !== null) return { level: before, note: 'The level before the change' };
  const level = latest?.baseline ?? null;
  if (level !== null) return { level, note: reset ? `From runs${reset}` : 'The normal level the latest run was compared with' };

  const total = monitorDetectConfig.minBaseline;
  if (baselineRunCount >= total) return { level, note: `${formatPlural(baselineRunCount, 'run')} counted: the next run is compared with them` };
  const start = baselineStart(learning);
  const since = start === 'reset' ? reset : start === 'change' ? ' since the change' : '';
  return { level, note: `${baselineRunCount} of ${formatPlural(total, 'run')} counted${since}` };
}

const ago = (n: number) => (n === 0 ? 'on the latest run' : `${formatPlural(n, 'run')} ago`);

/** The monitor's answer in one sentence. */
export function headline(status: ModelStatus, learning: Learning): string {
  const { runs, events, baselineRunCount, runTotals } = learning;
  const latest = latestReading(runs);
  if (status === 'no_data') {
    return runs.length === 0 ? 'Not run yet.' : `No run has finished yet: ${runs.length === 1 ? 'the only run' : `all ${formatPlural(runs.length, 'run')}`} failed.`;
  }
  if (status === 'changed') {
    const change = lastChange(events);
    const since = ago(runTotals.completedSinceChange);
    if (change?.kind === 'served_model') {
      const d = change.detail as ServedModelDetail | null;
      return `The provider started answering with a different model${d?.before && d.after ? ` (${d.before} → ${d.after})` : ''}, flagged ${since}.`;
    }
    if (change && change.before !== null && change.after !== null) {
      return `Pass rate ${change.after < change.before ? 'fell' : 'rose'} from ${formatPercent(change.before)} to ${formatPercent(change.after)}, flagged ${since}.`;
    }
    return 'Pass rate moved beyond normal run-to-run variation on the latest run.';
  }
  if (status === 'calibrating') {
    const total = monitorDetectConfig.minBaseline;
    if (baselineRunCount >= total) return 'The baseline is learned: the next run is the first compared with it.';
    if (baselineStart(learning) === 'reset') return `Learning the baseline again since the reset: ${baselineRunCount} of ${total} runs counted.`;
    return `Still learning what normal looks like: ${baselineRunCount} of ${total} runs done.`;
  }
  if (status === 'watching' && latest?.baseline != null) {
    return `Pass rate ${formatPercent(latest.passRate)} is drifting from its usual ${formatPercent(latest.baseline)}, not yet past the alert threshold.`;
  }
  return `No change detected in ${formatPlural(runTotals.completedSinceChange, 'run')}.`;
}
