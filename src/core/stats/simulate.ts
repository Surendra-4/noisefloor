/**
 * Seeded simulation of the streams the detector sees, shared by the unit tests and
 * `scripts/audit-detector.ts`. Not used at runtime.
 */
import type { Period } from './detector';
import type { ItemCounts } from './rates';

export type Rng = () => number;

/** xoshiro128** (Blackman & Vigna 2018), seeded through splitmix32. Uniform on [0, 1). */
export function createRng(seed: number): Rng {
  let x = seed | 0;
  const splitmix = () => {
    x = (x + 0x9e3779b9) | 0;
    let t = x ^ (x >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
  let a = splitmix();
  let b = splitmix();
  let c = splitmix();
  let d = splitmix();
  return () => {
    const r = Math.imul(b, 5);
    const out = Math.imul((r << 7) | (r >>> 25), 9) >>> 0;
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = (d << 11) | (d >>> 21);
    return out / 4294967296;
  };
}

/** Standard normal by Box–Muller. */
export const gaussian = (rng: Rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Student's t with integer df: Z / √(χ²_df / df). */
export function studentT(rng: Rng, df: number): number {
  let chi2 = 0;
  for (let i = 0; i < df; i++) chi2 += gaussian(rng) ** 2;
  return gaussian(rng) / Math.sqrt(chi2 / df);
}

const logit = (p: number) => Math.log(p / (1 - p));
const logistic = (x: number) => 1 / (1 + Math.exp(-x));

const spread = (count: number, from: number, to: number) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * i) / Math.max(1, count - 1));

/** Item pass probabilities of the simulated suites. Fixed grids, so every run audits the same suite. */
export const suites = {
  /** 120 items: 20 always pass, 40 in [0.95, 0.995], 36 in [0.70, 0.94], 24 in [0.20, 0.65]. Mean ≈ 0.82. */
  public: [...spread(20, 1, 1), ...spread(40, 0.95, 0.995), ...spread(36, 0.7, 0.94), ...spread(24, 0.2, 0.65)],
  /** 120 items: 12 always pass, 108 in [0.97, 0.998]. Mean ≈ 0.985: a few failures a day. */
  ceiling: [...spread(12, 1, 1), ...spread(108, 0.97, 0.998)],
  /** A small private monitor: 8 prompts, mostly reliable. */
  monitor: [1, 0.99, 0.98, 0.97, 0.95, 0.9, 0.8, 0.6],
};

export interface RateProfile {
  probs: number[];
  trials: number;
  /** SD of a day-level random effect shared by every item's logit (0 = pure binomial). */
  daySd: number;
}

/** A change applied to periods start ≤ t < end, as a logit shift on every item. */
export interface Change {
  start: number;
  end: number;
  logitShift: number;
}

const periodId = (t: number) => `p${String(t).padStart(5, '0')}`;

export function rateStream(rng: Rng, { probs, trials, daySd }: RateProfile, length: number, change?: Change): Period[] {
  const logits = probs.map(logit);
  const periods: Period[] = [];
  for (let t = 0; t < length; t++) {
    const offset = (daySd > 0 ? daySd * gaussian(rng) : 0) + (change && t >= change.start && t < change.end ? change.logitShift : 0);
    const counts: ItemCounts = {};
    for (let i = 0; i < logits.length; i++) {
      const p = logistic(logits[i] + offset);
      let k = 0;
      for (let r = 0; r < trials; r++) if (rng() < p) k++;
      counts[`i${i}`] = { n: trials, k };
    }
    periods.push({ id: periodId(t), obs: { kind: 'rate', counts } });
  }
  return periods;
}

/** Mean item probability after a logit shift. */
export const shiftedMean = (probs: number[], logitShift: number) =>
  probs.reduce((s, p) => s + logistic(logit(p) + logitShift), 0) / probs.length;

/** The logit shift that moves the suite's mean pass probability by `delta` (negative = drop). */
export function logitShiftFor(probs: number[], delta: number): number {
  const target = shiftedMean(probs, 0) + delta;
  let lo = -20;
  let hi = 20;
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    if (shiftedMean(probs, mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export type ScalarNoise = 'normal' | 'lognormal' | 't5';

/**
 * One value per period. normal: N(0, 1). lognormal: exp(0.25·Z) on the raw scale, a skewed
 * series as a raw latency median would be. t5: Student t with 5 df, occasional large spikes.
 * `change.logitShift` is read as an additive shift in the same units.
 */
export function scalarStream(rng: Rng, noise: ScalarNoise, length: number, change?: Change): Period[] {
  const periods: Period[] = [];
  for (let t = 0; t < length; t++) {
    const base = noise === 't5' ? studentT(rng, 5) : noise === 'lognormal' ? Math.exp(0.25 * gaussian(rng)) : gaussian(rng);
    const shift = change && t >= change.start && t < change.end ? change.logitShift : 0;
    periods.push({ id: periodId(t), obs: { kind: 'scalar', value: base + shift, n: 100 } });
  }
  return periods;
}
