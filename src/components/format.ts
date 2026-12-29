/**
 * Formatting for every number and date the site shows. Pure functions; safe in server and client code.
 * Dates are `Day` strings (YYYY-MM-DD, UTC) and are always shown in UTC.
 */
import { METRICS, type MetricKey, type MetricInfo } from '@/config/metrics';

const DASH = '–';

const nf = (digits: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 0.873 → "87.3%". */
export function formatPercent(share: number | null | undefined, digits = 1): string {
  if (share == null || !Number.isFinite(share)) return DASH;
  return `${nf(digits).format(share * 100)}%`;
}

/** A difference between two shares, in percentage points: -0.042 → "−4.2 pts". */
export function formatPoints(deltaShare: number | null | undefined, digits = 1): string {
  if (deltaShare == null || !Number.isFinite(deltaShare)) return DASH;
  return `${signed(deltaShare * 100, digits)} pts`;
}

/**
 * The difference between two shares that a reader gets by subtracting them as `formatPercent` shows
 * them: 0.92857 → 0.78571 reads "92.9%" to "78.6%", so −0.143. For text that shows both and the change.
 */
export function shownDifference(before: number, after: number): number {
  const shown = (share: number) => Number(formatPercent(share).replace(/[,%]/g, ''));
  return (shown(after) - shown(before)) / 100;
}

/** 812 → "812 ms"; 1840 → "1.84 s". */
export function formatMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return DASH;
  if (Math.abs(ms) >= 1000) return `${nf(2).format(ms / 1000)} s`;
  return `${Math.round(ms)} ms`;
}

/** 63.4 → "63 tokens/s". */
export function formatTokensPerSecond(tps: number | null | undefined): string {
  if (tps == null || !Number.isFinite(tps)) return DASH;
  return `${nf(tps < 10 ? 1 : 0).format(tps)} tokens/s`;
}

/** 412.6 → "413 tokens". */
export function formatTokens(tokens: number | null | undefined): string {
  if (tokens == null || !Number.isFinite(tokens)) return DASH;
  return `${nf(0).format(tokens)} tokens`;
}

/** 1.234 → "$1.23"; 0.0042 → "$0.0042"; 0 → "$0" (a free model, not a rounded-down price). */
export function formatUsd(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd)) return DASH;
  if (usd === 0) return '$0';
  const digits = Math.abs(usd) >= 1 ? 2 : Math.abs(usd) >= 0.01 ? 3 : 4;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(usd);
}

/** 1 → "1 day"; 12 → "12 days". */
export function formatDays(days: number | null | undefined): string {
  return formatPlural(days, 'day');
}

/** A window of days in running text: 1 → "the last day"; 30 → "the last 30 days". */
export function lastDays(days: number): string {
  return days === 1 ? 'the last day' : `the last ${formatDays(days)}`;
}

/** 18 403 → "18,403". */
export function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return formatNumber(n);
}

/**
 * The one plural helper: a count with its noun, thousands separated. 1 → "1 run", 3 → "3 runs",
 * (2, 'reply', 'replies') → "2 replies", 1200 → "1,200 requests". Missing → "–".
 */
export function formatPlural(n: number | null | undefined, singular: string, plural = `${singular}s`): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return `${formatNumber(n)} ${pluralWord(n, singular, plural)}`;
}

/** The noun alone, for a number shown apart from it: 1 → "day"; 0 or 12 → "days". */
export function pluralWord(n: number, singular: string, plural = `${singular}s`): string {
  return n === 1 ? singular : plural;
}

/** A count of repetitions in words: 1 → "once", 2 → "twice", 3 → "3 times". */
export function formatTimes(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${formatCount(n)} times`;
}

/** A plain number with a true minus sign: 18250 → "18,250"; -5.678 at 2 digits → "−5.68". */
export function formatNumber(n: number, digits = 0): string {
  const s = nf(digits).format(Math.abs(n));
  return n < 0 && Number(s) !== 0 ? `−${s}` : s;
}

/** 0.0123 → "0.012"; tiny values → "< 0.001". */
export function formatPValue(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return DASH;
  if (p < 0.001) return '< 0.001';
  return p.toFixed(3);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A moment in time: epoch milliseconds, a Date, or an ISO 8601 timestamp ("2026-12-24T17:47:00Z"). */
export type Instant = number | Date | string;

const BARE_DAY = /^\d{4}-\d{1,2}-\d{1,2}$/;

/** An instant's UTC day ("2026-12-24") and time ("17:47"); null when it is not a valid time. */
function utcParts(at: Instant): { day: string; time: string } | null {
  const ms = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(ms)) return null;
  const iso = new Date(ms).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/**
 * The one date format on the site, always in UTC.
 * - A `Day` string: "2026-12-03" → "3 Dec 2026"; `{ year: false }` → "3 Dec". A bare day has no time, so
 *   it never carries "UTC" (`time` is ignored for one).
 * - An instant (epoch ms, Date or ISO timestamp): its UTC day, "24 Dec 2026"; with `{ time: true }`
 *   "24 Dec 2026, 17:47 UTC" (`{ year: false, time: true }` → "24 Dec, 17:47 UTC").
 * Missing → "–"; a string that is neither is returned as it is.
 */
export function formatDay(day: Instant | null | undefined, opts: { year?: boolean; time?: boolean } = {}): string {
  if (day == null || day === '') return DASH;
  let ymd: string;
  let time: string | null = null;
  if (typeof day === 'string' && BARE_DAY.test(day)) {
    ymd = day;
  } else {
    const parts = utcParts(day);
    if (!parts) return typeof day === 'string' ? day : DASH;
    ymd = parts.day;
    time = parts.time;
  }
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d || m > 12) return typeof day === 'string' ? day : DASH;
  const base = `${d} ${MONTHS[m - 1]}`;
  const date = opts.year === false ? base : `${base} ${y}`;
  return opts.time && time ? `${date}, ${time} UTC` : date;
}

/** An instant's UTC time of day: "17:47 UTC". For a date with it, use `formatDay(at, { time: true })`. */
export function formatTime(at: Instant | null | undefined): string {
  if (at == null || at === '') return DASH;
  const parts = utcParts(at);
  return parts ? `${parts.time} UTC` : DASH;
}

/** Whole days from `from` to `to` (both `Day` strings, UTC). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * How many days a model has been tracked: the calendar days from its first run to its latest, both
 * counted, so a model first tested today has been tracked for 1 day. Null before the first run. Every
 * "tracked N days" on the site comes from here; "days since a change" is `daysBetween`, which is 0 on
 * the day itself.
 */
export function trackedDays(model: { firstDay: string | null; lastDay: string | null }): number | null {
  return model.firstDay && model.lastDay ? daysBetween(model.firstDay, model.lastDay) + 1 : null;
}

/** Format one value in a metric's own unit. */
export function formatMetric(metric: MetricKey, value: number | null | undefined): string {
  return formatByUnit(METRICS[metric].unit, value);
}

/** Format a value by unit name (for callers holding a `MetricInfo`). */
export function formatByUnit(unit: MetricInfo['unit'], value: number | null | undefined): string {
  switch (unit) {
    case 'share':
      return formatPercent(value);
    case 'ms':
      return formatMs(value);
    case 'tokens_per_s':
      return formatTokensPerSecond(value);
    case 'tokens':
      return formatTokens(value);
    case 'usd_per_1k':
      return value == null ? DASH : `${formatUsd(value)} per 1k`;
  }
}

/** A relative change as a secondary figure: 640 → 1112: "+73.8%". Never use it for shares. */
export function formatRelativeChange(before: number | null, after: number | null): string {
  if (before == null || after == null || before === 0) return DASH;
  return `${signed(((after - before) / before) * 100, 1)}%`;
}

/**
 * The one range format: a 95% interval in the metric's unit, "84.1–89.0%" (one % at the end), or for a
 * change (`asDelta`) "−6.1 to −2.3 pts" and "+420 to +489 ms". Changes always print in the same unit as
 * `formatSignedByUnit`. Pass a unit instead of a metric for numbers that are not a public metric, such
 * as a monitor's pass rate: `formatInterval('share', 0.354, 0.879)` → "35.4–87.9%".
 */
export function formatInterval(
  metric: MetricKey | MetricInfo['unit'],
  low: number | null | undefined,
  high: number | null | undefined,
  opts: { asDelta?: boolean } = {},
): string {
  if (low == null || high == null || !Number.isFinite(low) || !Number.isFinite(high)) return DASH;
  const unit = metric in METRICS ? METRICS[metric as MetricKey].unit : (metric as MetricInfo['unit']);
  if (opts.asDelta) {
    const [lo, hi] = [signedNumberByUnit(unit, low), signedNumberByUnit(unit, high)];
    return `${lo} to ${hi} ${UNIT_SUFFIX[unit]}`;
  }
  if (unit === 'share') return `${nf(1).format(low * 100)}–${nf(1).format(high * 100)}%`;
  return `${formatByUnit(unit, low)} – ${formatByUnit(unit, high)}`;
}

export interface ChangeSize {
  /** "−3.9 pts", "+472 ms": the estimate in the metric's unit. */
  estimate: string;
  /** "95% interval −5.8 to −1.9 pts": same unit as the estimate, so it visibly contains it. */
  interval: string | null;
  /** "+73.8%": relative change for non-share metrics, as a secondary figure. Null for shares. */
  relative: string | null;
}

/**
 * Format a change event's size with its interval, all in the metric's natural unit
 * (`delta` = after − before; `ciLow`/`ciHigh` bound `delta`).
 */
export function formatChangeSize(
  metric: MetricKey,
  change: { before: number | null; after: number | null; delta: number | null; ciLow: number | null; ciHigh: number | null },
): ChangeSize {
  const unit = METRICS[metric].unit;
  const delta = change.delta ?? (change.before != null && change.after != null ? change.after - change.before : null);
  return {
    estimate: delta == null ? DASH : formatSignedByUnit(unit, delta),
    interval:
      change.ciLow == null || change.ciHigh == null
        ? null
        : `95% interval ${formatInterval(metric, change.ciLow, change.ciHigh, { asDelta: true })}`,
    relative: unit === 'share' ? null : formatRelativeChange(change.before, change.after),
  };
}

const UNIT_SUFFIX: Record<MetricInfo['unit'], string> = {
  share: 'pts',
  ms: 'ms',
  tokens_per_s: 'tokens/s',
  tokens: 'tokens',
  usd_per_1k: 'USD per 1k',
};

/** A signed difference with its unit: shares in points. */
export function formatSignedByUnit(unit: MetricInfo['unit'], v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  return `${signedNumberByUnit(unit, v)} ${UNIT_SUFFIX[unit]}`;
}

function signedNumberByUnit(unit: MetricInfo['unit'], v: number): string {
  switch (unit) {
    case 'share':
      return signed(v * 100, 1);
    case 'ms':
    case 'tokens':
      return signed(v, 0);
    case 'tokens_per_s':
      return signed(v, 1);
    case 'usd_per_1k':
      return signed(v, Math.abs(v) >= 1 ? 2 : 4);
  }
}

/** Look up a metric's label, also for "quality.<category>" keys. */
export function metricLabel(metric: string): string {
  if (metric in METRICS) return METRICS[metric as MetricKey].label;
  if (metric.startsWith('quality.')) return `Quality: ${metric.slice('quality.'.length).replaceAll('_', ' ')}`;
  return metric;
}

/** Narrow a stored metric string to a `MetricKey` (per-category keys fall back to quality). */
export function toMetricKey(metric: string): MetricKey {
  return metric in METRICS ? (metric as MetricKey) : 'quality';
}

function signed(n: number, digits: number): string {
  const s = nf(digits).format(Math.abs(n));
  if (Number(s) === 0) return s;
  return n < 0 ? `−${s}` : `+${s}`;
}
