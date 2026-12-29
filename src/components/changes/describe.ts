/**
 * Plain-language statements about a change event, built only from its stored numbers.
 * Shared by the change pages, the model page, the feed and the share images so they never disagree.
 * Sizes come from `formatChangeSize`, so an estimate and its interval always share one unit.
 */
import { detectConfig } from '@/config/monitoring';
import type { ChangeEvidence, ChangeKind, ChangeSummary } from '@/db/read-models';
import { formatChangeSize, formatDay, formatInterval, formatMetric, metricLabel, toMetricKey } from '../format';

export const KIND_LABELS: Record<ChangeKind, string> = {
  shift: 'Sustained shift',
  anomaly: 'One-day anomaly',
  alias: 'Alias re-point',
};

/** Speed shifts are flagged and listed but do not reset a model's "days since change" counter. */
export const isBehaviourChange = (c: Pick<ChangeSummary, 'kind' | 'metric'>) =>
  c.kind === 'alias' || (c.kind === 'shift' && (detectConfig.behaviourMetrics as readonly string[]).includes(c.metric));

/** The metrics whose sustained shift resets a counter, as prose: "quality, refusals or output length". */
export const BEHAVIOUR_METRICS_TEXT = (() => {
  const labels = detectConfig.behaviourMetrics.map((k) => metricLabel(k).toLowerCase());
  return labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}`;
})();

const rose = (c: ChangeSummary) => (c.direction ? c.direction === 'up' : (c.delta ?? 0) > 0);

/** A short headline: "Meridian Pro: quality dropped". */
export function changeTitle(c: ChangeSummary): string {
  const label = metricLabel(c.metric).toLowerCase();
  if (c.kind === 'alias') return `${c.modelName}: alias re-pointed`;
  if (c.kind === 'anomaly') return `${c.modelName}: one-day ${rose(c) ? 'spike' : 'dip'} in ${label}`;
  return `${c.modelName}: ${label} ${rose(c) ? 'rose' : 'dropped'}`;
}

/**
 * A model's name where no "Simulated" tag sits beside it (a menu, a feed entry's title, a browser tab):
 * a simulated model says so itself.
 */
export const labelledName = (name: string, simulated: boolean) => (simulated ? `${name} (simulated)` : name);

/** `changeTitle` for those places: "Meridian Pro (simulated): quality dropped". */
export const labelledChangeTitle = (c: ChangeSummary) => changeTitle({ ...c, modelName: labelledName(c.modelName, c.simulated) });

/** One sentence stating what was found. Says nothing the stored numbers do not support. */
export function describeChange(c: ChangeSummary, evidence?: ChangeEvidence): string {
  const detected = formatDay(c.detectedDay);
  if (c.kind === 'alias') {
    if (evidence?.servedBefore && evidence.servedAfter) {
      return `The provider re-pointed this alias: it reported serving ${evidence.servedBefore} before ${formatDay(c.onsetDay)} and ${evidence.servedAfter} after. Detected on ${detected}.`;
    }
    return `The provider re-pointed this alias to a different underlying model. Detected on ${detected}.`;
  }

  const metric = toMetricKey(c.metric);
  const label = metricLabel(c.metric);
  if (c.kind === 'anomaly') {
    return `${label} was ${formatMetric(metric, c.after)} on ${detected}, against a normal level of ${formatMetric(metric, c.before)}: one day far outside normal variation.`;
  }

  const size = formatChangeSize(metric, c);
  const abs = size.estimate.replace(/^[+−]/, '').replace(/ pts$/, ' points');
  const when =
    c.onsetDay === c.detectedDay ? `on ${detected}` : `starting around ${formatDay(c.onsetDay)} and flagged on ${detected}`;
  return `${label} ${rose(c) ? 'rose' : 'dropped'} ${abs}${size.relative ? ` (${size.relative})` : ''}, from ${formatMetric(metric, c.before)} to ${formatMetric(metric, c.after)}, ${when}. 95% interval for the change: ${formatInterval(metric, c.ciLow, c.ciHigh, { asDelta: true })}.`;
}
