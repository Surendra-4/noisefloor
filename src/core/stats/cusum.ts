/**
 * CUSUM run lengths, budget-derived thresholds and detection power.
 */
import { normalQuantile } from './distributions';
import type { ItemCounts } from './rates';

/**
 * Siegmund's (1985, "Sequential Analysis", §X.2) approximation to the one-sided CUSUM average run
 * length for N(μ, 1) increments, reference value k and threshold h, with drift = μ − k:
 * ARL ≈ (e^(−2·drift·b) + 2·drift·b − 1) / (2·drift²), b = h + 1.166.
 * 1.166 = 2 × 0.583 is the overshoot correction for normal increments.
 */
function siegmundArl(drift: number, h: number): number {
  const b = h + 1.166;
  if (Math.abs(drift) < 1e-9) return b * b;
  return (Math.exp(-2 * drift * b) + 2 * drift * b - 1) / (2 * drift * drift);
}

/**
 * In-control average run length of the two-sided tabular CUSUM: the two symmetric arms combine
 * as 1/ARL = 1/ARL⁺ + 1/ARL⁻ (Lucas & Crosier 1982, Technometrics 24), so ARL₀ = ARL⁺/2.
 */
export function cusumArl0(h: number, k: number): number {
  if (!(k > 0)) throw new RangeError(`cusumArl0: k must be positive, got ${k}`);
  return siegmundArl(-k, h) / 2;
}

export interface BudgetInput {
  /** Streams that can alarm, all sharing the budget. */
  streams: number;
  /** Periods per stream per year (365 for a daily series; runs per year for a monitor). */
  periodsPerYear: number;
  /** Expected false alarms per year across all streams, for shifts and separately for anomalies. */
  falseAlarmsPerYear: number;
  k: number;
}

/**
 * Thresholds that spend a false-alarm budget: h so the two-sided ARL₀ is at least
 * streams × periodsPerYear / falseAlarmsPerYear, and anomalyZ so the expected number of
 * single-period false anomalies across all streams is falseAlarmsPerYear.
 */
export function thresholdsForBudget({ streams, periodsPerYear, falseAlarmsPerYear, k }: BudgetInput): {
  h: number;
  anomalyZ: number;
} {
  const periods = (streams * periodsPerYear) / falseAlarmsPerYear;
  if (!(periods > 1)) throw new RangeError('thresholdsForBudget: budget allows an alarm every period');
  let lo = 0;
  let hi = 1;
  while (cusumArl0(hi, k) < periods) hi *= 2;
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    if (cusumArl0(mid, k) < periods) lo = mid;
    else hi = mid;
  }
  return { h: hi, anomalyZ: -normalQuantile(1 / periods / 2) };
}

export interface PowerInput {
  /** Per-item counts from a long stable baseline; their rates stand in for the true pass rates. */
  baseline: ItemCounts;
  trialsPerItemPerPeriod: number;
  h: number;
  k: number;
  /** Sustained changes in equal-weight suite rate to evaluate, e.g. [0.02, 0.05]. Sign is ignored. */
  shifts: number[];
}

/**
 * Standard error of one period's suite rate and the expected periods from the start of a
 * sustained shift to the alarm (Siegmund's zero-state ARL for drift shift/se − k), never below 2
 * because the detector caps one period's contribution below h. It assumes binomial variation, a
 * long baseline at the true level and a shift spread over the items as a common logit move, so it
 * is a best case: in the audit (public suite, change 80 days into the regime) the simulated mean
 * delay matched it from 12 points up, ran about one period longer at 5–8 points and 25–30% longer
 * at 2–3 points; early in a regime and under overdispersion the detector is slower still. Present
 * it as "at best", next to the audit's simulated delays.
 */
export function detectionPower({ baseline, trialsPerItemPerPeriod, h, k, shifts }: PowerInput): {
  sePerPeriod: number;
  delays: Array<{ shift: number; expectedPeriods: number }>;
} {
  let variance = 0;
  let items = 0;
  for (const id in baseline) {
    const { n, k: events } = baseline[id];
    if (n <= 0) continue;
    const p = events / n;
    variance += (p * (1 - p)) / trialsPerItemPerPeriod;
    items++;
  }
  if (items === 0) throw new RangeError('detectionPower: baseline has no valid trials');
  const sePerPeriod = Math.sqrt(variance) / items;
  return {
    sePerPeriod,
    delays: shifts.map((shift) => {
      const drift = Math.abs(shift) / sePerPeriod - k;
      return { shift, expectedPeriods: Number.isFinite(drift) ? Math.max(2, siegmundArl(drift, h)) : 2 };
    }),
  };
}
