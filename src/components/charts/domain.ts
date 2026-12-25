/**
 * Y-axis domains per metric unit. A minimum span keeps ordinary noise looking like noise:
 * a quality score moving between 86% and 87% should not fill the whole chart height.
 */
import type { CSSProperties } from 'react';
import type { MetricInfo } from '@/config/metrics';

/**
 * Inline style for a label placed at `fraction` (0 to 1) along an x-axis or plot. `--at` (0 to 100) lets
 * the CSS centre the label on its point and slide it inward near either end, so a first or last label
 * never sticks out past the axis and widens a phone page (see `.xTick` and `.tooltip`).
 */
export function edgeSafeStyle(fraction: number): CSSProperties {
  const at = Math.round(Math.min(1, Math.max(0, fraction)) * 10_000) / 100;
  return { left: `${at}%`, '--at': at } as CSSProperties;
}

/**
 * Inline position for a shaded zone's label, from fractions (0 to 1) of the plot width. The label reads
 * from the zone's left edge; a zone that starts late in the plot labels itself from its right edge, so
 * the word stays on the plot instead of running past it.
 */
export function zoneLabelStyle(start: number, end: number): CSSProperties {
  const pct = (f: number) => `${Math.round(Math.min(1, Math.max(0, f)) * 10_000) / 100}%`;
  return start > 0.6 ? { right: `max(4px, calc(${pct(1 - end)} + 4px))` } : { left: `max(4px, calc(${pct(start)} + 4px))` };
}

/**
 * Indices that are defined while both neighbours are not. A line or area through such a point has
 * no length, so charts draw it as a dot and an interval bar instead (one tracked day, for example).
 */
export function isolatedIndices(defined: readonly boolean[]): number[] {
  return defined.flatMap((on, i) => (on && !defined[i - 1] && !defined[i + 1] ? [i] : []));
}

/** Series this short mark every day with a dot, so a few days read as separate readings. */
export const SHORT_SERIES = 14;

/** Indices to mark with a dot: every defined point in a short series, otherwise only isolated ones. */
export function dottedIndices(defined: readonly boolean[]): number[] {
  if (defined.length <= SHORT_SERIES) return defined.flatMap((on, i) => (on ? [i] : []));
  return isolatedIndices(defined);
}

export function yDomain(unit: MetricInfo['unit'], values: number[]): [number, number] {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return unit === 'share' ? [0, 1] : [0, 1];
  let lo = Math.min(...finite);
  let hi = Math.max(...finite);

  if (unit === 'share') {
    const minSpan = 0.1; // 10 points
    if (hi - lo < minSpan) {
      const mid = (hi + lo) / 2;
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
    const pad = (hi - lo) * 0.12;
    lo = Math.max(0, lo - pad);
    hi = Math.min(1, hi + pad);
    if (hi - lo < minSpan) {
      // Clamped against 0 or 1: grow inward.
      if (lo === 0) hi = minSpan;
      else lo = 1 - minSpan;
    }
    return [lo, hi];
  }

  // Natural units, every value zero (a free model's cost): zero sits on the bottom gridline under a
  // small fixed span. A span around the middle would centre on nothing and leave the line off-chart.
  if (lo === 0 && hi === 0) return [0, unit === 'usd_per_1k' ? 1 : 10];

  // Natural units: at least ±15% around the middle, never below zero.
  const mid = (hi + lo) / 2;
  const minSpan = Math.abs(mid) * 0.3;
  if (hi - lo < minSpan) {
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const pad = (hi - lo) * 0.12;
  return [Math.max(0, lo - pad), hi + pad];
}
