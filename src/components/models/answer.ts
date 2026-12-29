/**
 * The model page's answer to "did this model change?", in plain sentences built from the data.
 * "No change detected" always travels with the detection limit; it never becomes "did not change".
 */
import { detectConfig } from '@/config/monitoring';
import type { ChangeEvidence, DetectionPower, ModelDetail, ModelSummary } from '@/db/read-models';
import { describeChange } from '../changes/describe';
import { formatDay, formatDays, formatPlural, metricLabel, pluralWord, trackedDays } from '../format';

export interface ModelAnswer {
  /** The finding, one sentence. */
  headline: string;
  /** What the finding rests on and what it cannot see. */
  detail: string[];
}

/** "about 6 days"; very slow detection is not worth a precise number. */
const approxDays = (n: number) => (n > 365 ? 'more than a year' : `about ${formatDays(Math.max(1, Math.round(n)))}`);

/** What the detector can see at today's sampling, for quality. */
export function detectionLimit(power: DetectionPower | null): string | null {
  if (!power) return null;
  const at = (shift: number) => power.delays.find((d) => Math.abs(d.shift - shift) < 1e-9);
  const big = at(0.05) ?? power.delays.at(-1);
  const small = at(0.02) ?? power.delays[0];
  if (!big) return null;
  const pts = (s: number) => formatPlural(Math.round(s * 100), 'point');
  const first = `At the current sampling, a sustained quality drop of ${pts(big.shift)} would be flagged in ${approxDays(big.expectedDays)} at best`;
  const second = small && small !== big ? `, and one of ${pts(small.shift)} in ${approxDays(small.expectedDays)} at best` : '';
  return `${first}${second}; in simulations the detector is slower, especially soon after a change. Smaller or briefer changes can go unseen.`;
}

/**
 * The day count shown beside a model's state, on its page and its share image: days tracked while
 * nothing has ever been flagged (counted as the models table counts them), days since the last change
 * once something has. The caption agrees with the number; the label is the same fact for screen readers.
 * Null before the first run.
 */
export function dayCounter(
  s: Pick<ModelSummary, 'daysSinceChange' | 'neverChanged' | 'firstDay' | 'lastDay'>,
): { value: number; caption: string; label: string } | null {
  const value = s.neverChanged ? trackedDays(s) : s.daysSinceChange;
  if (value == null) return null;
  const days = pluralWord(value, 'day');
  return s.neverChanged
    ? { value, caption: `${days} tracked, no change`, label: `${formatDays(value)} tracked with no change in behaviour detected.` }
    : { value, caption: `${days} since last change`, label: `${formatDays(value)} since the last detected change in behaviour.` };
}

/** The counter's meaning in words, so a listed speed change never reads as a contradiction. */
export function counterPhrase(d: ModelDetail): string | null {
  const s = d.summary;
  if (s.daysSinceChange == null) return null;
  if (s.neverChanged || !s.lastChange) return `in ${formatDays(trackedDays(s))} of tracking`;
  const what = s.lastChange.kind === 'alias' ? 'alias re-point' : `${metricLabel(s.lastChange.metric).toLowerCase()} shift`;
  return `in the ${formatDays(s.daysSinceChange)} since the ${what} detected on ${formatDay(s.lastChange.detectedDay)}`;
}

export function modelAnswer(d: ModelDetail, lastChangeEvidence?: ChangeEvidence): ModelAnswer {
  const s = d.summary;
  if (s.status === 'no_data') {
    return { headline: 'No completed run yet.', detail: ['Readings start after this model’s first daily run.'] };
  }
  if (s.status === 'calibrating') {
    const valid = d.series.quality.filter((p) => p.state !== 'insufficient').length;
    return {
      headline: 'Still calibrating: no change can be flagged yet.',
      detail: [
        `The detector first learns this model’s normal day-to-day variation. ${valid} of the ${detectConfig.minBaselineRate} valid days it needs ${pluralWord(valid, 'is', 'are')} measured.`,
      ],
    };
  }

  const limit = detectionLimit(d.power);
  const since = counterPhrase(d);
  const speed = d.changes.find(
    (c) => c.kind === 'shift' && (c.metric === 'ttft' || c.metric === 'tps') && c.detectedDay > (s.lastChange?.detectedDay ?? ''),
  );
  const speedNote = speed
    ? `A speed change (${metricLabel(speed.metric).toLowerCase()}) was flagged on ${formatDay(speed.detectedDay)}. Speed changes are listed below but do not count as a change in behaviour.`
    : null;
  const notes = (...lines: Array<string | null>) => lines.filter((l): l is string => l !== null);

  if (s.status === 'changed' && s.lastChange) {
    return {
      headline: describeChange(s.lastChange, lastChangeEvidence),
      detail: notes('Days since change restarted from zero on the day it was detected.', speedNote, limit),
    };
  }
  if (s.status === 'watching') {
    const moving = detectConfig.behaviourMetrics
      .filter((key) => s.latest[key]?.state === 'watching')
      .map((key) => metricLabel(key).toLowerCase());
    return {
      headline: `Watching, not flagged: ${moving.join(' and ') || 'a behaviour metric'} ${moving.length > 1 ? 'have' : 'has'} moved away from ${moving.length > 1 ? 'their' : 'its'} normal level, but not far enough, for long enough, to flag.`,
      detail: notes(since ? `No change in behaviour detected ${since}.` : null, speedNote, limit),
    };
  }
  return {
    headline: `No change in behaviour detected ${since ?? 'yet'}.`,
    detail: notes(speedNote, limit),
  };
}

/**
 * The answer for a model no longer in the daily run (same words as the models page's "No longer tracked"):
 * nothing can be flagged after its last run, so modelAnswer's live wording ("still calibrating", "no
 * change yet") would mislead.
 */
export function retiredAnswer(d: ModelDetail): ModelAnswer {
  const s = d.summary;
  const flagged = d.changes.length;
  return {
    headline: `No longer tested: nothing can be flagged after ${s.lastDay ? `its last run on ${formatDay(s.lastDay)}` : 'it left the daily run'}.`,
    detail: [
      'Dropped from the daily run. The readings below stop at its last run.',
      s.status === 'calibrating'
        ? 'It left before calibration finished, so no change could be flagged for it.'
        : flagged === 0
          ? 'Nothing was flagged while it was tracked.'
          : `Flagged while it was tracked: ${formatPlural(flagged, 'event')}, listed under Flagged changes.`,
    ],
  };
}
