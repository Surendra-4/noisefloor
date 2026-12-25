/**
 * Shapes the public pages read. `src/db/queries.ts` returns these; pages and components
 * take them as props. Shares are fractions 0..1; other units are listed in `src/config/metrics.ts`.
 */
import type { MetricKey } from '@/config/metrics';
import type { Day } from '@/core/types';

export type StreamState = 'calibrating' | 'stable' | 'watching' | 'alarm' | 'insufficient';

/**
 * Failed share of the valid repeats of one suite item on one day, 0 to 1 (with one repeat: 0 or 1).
 * null when the item has no valid sample (provider error, or not run).
 */
export type ItemOutcome = number | null;

/**
 * What a visitor is told about a model today.
 * - no_data: tracked, but no completed run yet
 * - calibrating: still measuring the model's normal variation (including days too thin to score before a
 *   baseline exists); no flags possible yet
 * - stable: no change detected
 * - watching: an unusual run of days that has not reached the alarm threshold
 * - changed: a sustained shift in a behaviour metric (`detectConfig.behaviourMetrics`) or an alias
 *   re-point was detected in the last `RECENT_CHANGE_DAYS` days
 */
export type ModelStatus = 'no_data' | 'calibrating' | 'stable' | 'watching' | 'changed';

/** A change stays the headline state of a model for this many days after it is detected. */
export const RECENT_CHANGE_DAYS = 7;

export interface MetricPoint {
  day: Day;
  value: number;
  ciLow: number | null;
  ciHigh: number | null;
  /** Valid samples behind the value. */
  n: number;
  /** The level the day was compared against; null while calibrating. */
  baseline: number | null;
  z: number | null;
  state: StreamState;
  anomaly: boolean;
}

export type ChangeKind = 'shift' | 'anomaly' | 'alias';

export interface ChangeSummary {
  /** URL slug. */
  id: string;
  modelId: string;
  modelName: string;
  vendor: string;
  simulated: boolean;
  /** A `MetricKey`, or "quality.<category>" (never alarmed, so in practice a `MetricKey`). */
  metric: string;
  kind: ChangeKind;
  direction: 'up' | 'down' | null;
  onsetDay: Day;
  detectedDay: Day;
  /**
   * `before`, `after`, `delta`, `ciLow` and `ciHigh` share the metric's natural unit (shares as
   * fractions, ms, tokens/s, tokens). Null for alias events.
   */
  before: number | null;
  after: number | null;
  /** after − before. */
  delta: number | null;
  /** 95% interval for `delta`; it brackets `delta`. */
  ciLow: number | null;
  ciHigh: number | null;
  pValue: number | null;
  z: number | null;
  nBefore: number | null;
  nAfter: number | null;
  /** For an anomaly inside the onset-to-detected window of a shift (same model, metric and harness version): that shift's id, so pages can fold it under the shift. Otherwise null. */
  partOfShift: string | null;
}

/** One test item's results before and after a change. */
export interface ItemMover {
  itemId: string;
  before: { n: number; k: number };
  after: { n: number; k: number };
  /** Change in the item's pass (or refusal) share. */
  delta: number;
}

/** Stored in `change_events.detail`. */
export interface ChangeEvidence {
  /** Rate metrics: the items that moved most. */
  movers?: ItemMover[];
  /** Alias events: the served-model ids the provider reported before and after. */
  servedBefore?: string;
  servedAfter?: string;
}

export interface ChangeDetail extends ChangeSummary {
  evidence: ChangeEvidence;
  /** The metric's daily series from 30 days before onset to 30 days after detection. */
  series: MetricPoint[];
}

export interface ModelSummary {
  /** `${provider}/${slug}`; the page lives at `/models/${id}`. */
  id: string;
  name: string;
  vendor: string;
  provider: string;
  apiModel: string;
  pinned: boolean;
  simulated: boolean;
  /** False when the model was dropped from tracking; history stays visible. */
  active: boolean;
  status: ModelStatus;
  /**
   * Whole days from the detection day of the last behaviour change (a shift in a behaviour metric,
   * or an alias re-point) to the latest run; when nothing has ever been detected, days since
   * tracking began. One-day anomalies and speed shifts do not reset it. Null with no data.
   */
  daysSinceChange: number | null;
  /** True when `daysSinceChange` counts from the first tracked day because no change was ever detected. */
  neverChanged: boolean;
  firstDay: Day | null;
  lastDay: Day | null;
  /** Latest day's value for each metric; null where the metric has no data. */
  latest: Record<MetricKey, MetricPoint | null>;
  /** Daily quality for the last 30 tracked days, oldest first. */
  qualityTrace: Array<{ day: Day; value: number; anomaly: boolean }>;
  /** The behaviour change `daysSinceChange` counts from, if any. */
  lastChange: ChangeSummary | null;
  /** Served-model id the provider reported on the latest day (shows where an alias points). */
  servedModel: string | null;
}

export interface SiteSummary {
  /** Active models first, then by name. */
  models: ModelSummary[];
  /** Smallest `daysSinceChange` among models that have had a detected change; null if none ever. */
  daysSinceAnyChange: number | null;
  /** Latest day with a completed run. */
  lastRunDay: Day | null;
  /** Test items in the current suite version, and how many times each is sent per model per day. */
  suite: { version: string; items: number; repsPerItem: number };
  /** Valid samples stored across all models. */
  totalSamples: number;
  /** True when any listed model is simulated: the site shows a demo-data notice. */
  hasSimulated: boolean;
}

/** One test item's recent results for a model. */
export interface ItemStat {
  itemId: string;
  category: string;
  /** Valid trials and passes over the last 30 tracked days. */
  n: number;
  passes: number;
  refusals: number;
}

/** How sensitive the detector currently is for a model's quality stream. */
export interface DetectionPower {
  /** Standard error of one day's quality score, as a share. */
  sePerDay: number;
  /** Expected days to flag a sustained drop of the given size (a share, e.g. 0.05 = 5 points). */
  delays: Array<{ shift: number; expectedDays: number }>;
}

export interface ModelDetail {
  summary: ModelSummary;
  suiteVersion: string;
  /** Full daily series per metric for the current suite version, oldest first. */
  series: Record<MetricKey, MetricPoint[]>;
  /** Daily quality per test category. */
  categories: Array<{ category: string; series: MetricPoint[] }>;
  /** Every event for this model, newest first. */
  changes: ChangeSummary[];
  items: ItemStat[];
  /** Null until the quality stream has left calibration. */
  power: DetectionPower | null;
  /** Days on which the test harness itself changed (a new suite version began). */
  harnessChanges: Day[];
}
