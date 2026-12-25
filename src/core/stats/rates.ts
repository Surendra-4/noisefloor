/**
 * Rates over a fixed set of test items. Items are strata, not a sample: the question is always
 * "did the model's behaviour on these items change", so every method conditions on the items.
 */
import { normalQuantile, upperToZ } from './distributions';

/** Valid trials `n` and events `k` (passes or refusals) per test item. */
export type ItemCounts = Record<string, { n: number; k: number }>;

export interface Interval {
  low: number;
  high: number;
}

const zFor = (confidence: number) => normalQuantile(0.5 + confidence / 2);

/** Wilson score interval for a binomial proportion; accepts non-integer (effective) counts. */
function wilsonAt(k: number, n: number, z: number): Interval {
  if (!(n > 0)) throw new RangeError(`wilsonInterval: n must be positive, got ${n}`);
  const p = k / n;
  const z2n = (z * z) / n;
  const center = (p + z2n / 2) / (1 + z2n);
  const half = (z / (1 + z2n)) * Math.sqrt((p * (1 - p)) / n + z2n / (4 * n));
  // At p = 0 or 1 the matching bound is exactly 0 or 1; computing it would leave rounding dust.
  return { low: p <= 0 ? 0 : Math.max(0, center - half), high: p >= 1 ? 1 : Math.min(1, center + half) };
}

/** Wilson (1927) score interval for k events in n trials. */
export const wilsonInterval = (k: number, n: number, confidence = 0.95): Interval => wilsonAt(k, n, zFor(confidence));

export interface SuiteRate extends Interval {
  rate: number;
  se: number;
  /** Valid trials behind the rate. */
  n: number;
  items: number;
}

/**
 * Equal-weight suite rate: the mean over items of k/n.
 *
 * Its variance is Σ p_i(1−p_i)/n_i / I², which cannot be estimated per item from 1–3 trials.
 * By concavity it is at most p̄(1−p̄)/N_eff with N_eff = I²/Σ(1/n_i) (exact when all n_i are
 * equal): independent trials with unequal success probabilities vary no more than binomial
 * trials at their mean (Hoeffding 1956, Ann. Math. Statist. 27). The interval is therefore
 * Wilson's at the effective sample size, conservative for any spread of item difficulty and
 * free of a variance estimate that collapses to zero when an item passes every time.
 */
function suiteRateAt(counts: ItemCounts, z: number): SuiteRate {
  let sum = 0;
  let inverseN = 0;
  let n = 0;
  let items = 0;
  for (const id in counts) {
    const c = counts[id];
    if (c.n <= 0) continue;
    sum += c.k / c.n;
    inverseN += 1 / c.n;
    n += c.n;
    items++;
  }
  if (items === 0) throw new RangeError('suiteRate: no item has a valid trial');
  const rate = sum / items;
  const nEff = (items * items) / inverseN;
  return { rate, se: Math.sqrt((rate * (1 - rate)) / nEff), ...wilsonAt(rate * nEff, nEff, z), n, items };
}

export const suiteRate = (counts: ItemCounts, confidence = 0.95): SuiteRate => suiteRateAt(counts, zFor(confidence));

/** The two count sets restricted to items with valid trials on both sides. */
function commonItems(before: ItemCounts, after: ItemCounts): [ItemCounts, ItemCounts] {
  const b: ItemCounts = {};
  const a: ItemCounts = {};
  for (const id in after) {
    if (after[id].n > 0 && before[id]?.n > 0) {
      b[id] = before[id];
      a[id] = after[id];
    }
  }
  return [b, a];
}

export interface RateDifference extends Interval {
  /** after − before, in equal-weight suite rate. */
  delta: number;
  before: number;
  after: number;
  se: number;
  nBefore: number;
  nAfter: number;
  items: number;
}

/**
 * Difference in suite rate over the items present on both sides, with Newcombe's hybrid score
 * interval (Newcombe 1998, Statist. Med. 17, method 10) built from the two conservative suite
 * intervals above. `z` is the critical value; the detector passes an inflated one when the
 * day-to-day variation exceeds binomial.
 */
export function rateDifferenceAt(before: ItemCounts, after: ItemCounts, z: number): RateDifference {
  const [b, a] = commonItems(before, after);
  const sb = suiteRateAt(b, z);
  const sa = suiteRateAt(a, z);
  const delta = sa.rate - sb.rate;
  return {
    delta,
    before: sb.rate,
    after: sa.rate,
    se: Math.hypot(sa.se, sb.se),
    low: delta - Math.hypot(sa.rate - sa.low, sb.high - sb.rate),
    high: delta + Math.hypot(sa.high - sa.rate, sb.rate - sb.low),
    nBefore: sb.n,
    nAfter: sa.n,
    items: sa.items,
  };
}

export const rateDifference = (before: ItemCounts, after: ItemCounts, confidence = 0.95): RateDifference =>
  rateDifferenceAt(before, after, zFor(confidence));

/**
 * Conditional distribution of the events on the `after` side of one item, given both sides'
 * trials and the item's total events: hypergeometric. Returned as [lowest support value, pmf],
 * or null when the margins leave a single possible value (the item carries no information).
 * Probabilities are built outwards from the mode by ratio recurrences so nothing overflows.
 */
function hypergeometric(nAfter: number, nBefore: number, events: number): [number, Float64Array] | null {
  const total = nAfter + nBefore;
  const lo = Math.max(0, nAfter - (total - events));
  const hi = Math.min(nAfter, events);
  if (lo >= hi) return null;
  const pmf = new Float64Array(hi - lo + 1);
  const mode = Math.min(hi, Math.max(lo, Math.floor(((nAfter + 1) * (events + 1)) / (total + 2))));
  // P(x+1)/P(x) = (m−x)(n−x) / ((x+1)(N−m−n+x+1))
  const ratio = (x: number) => ((events - x) * (nAfter - x)) / ((x + 1) * (total - events - nAfter + x + 1));
  pmf[mode - lo] = 1;
  let sum = 1;
  for (let x = mode; x < hi; x++) sum += pmf[x + 1 - lo] = pmf[x - lo] * ratio(x);
  for (let x = mode; x > lo; x--) sum += pmf[x - 1 - lo] = pmf[x - lo] / ratio(x - 1);
  for (let i = 0; i < pmf.length; i++) pmf[i] /= sum;
  return [lo, pmf];
}

export interface CmhResult {
  /**
   * Signed normal score of the exact conditional test (positive = higher rate after):
   * Φ⁻¹ of the mid-p tail. Agrees with `zAsymptotic` when events are plentiful and stays
   * honest when they are sparse.
   */
  z: number;
  /** Two-sided mid-p value of the exact conditional test, 2Φ(−|z|). */
  pValue: number;
  /** Classical Cochran–Mantel–Haenszel z (no continuity correction); z² is the CMH statistic. */
  zAsymptotic: number;
  /** Items whose margins allow more than one outcome. */
  informativeItems: number;
}

/**
 * Cochran–Mantel–Haenszel test across items of "after" against "before" (Mantel & Haenszel 1959;
 * exact conditional version: Mehta, Patel & Gray 1985, JASA 80). Conditioning on each item's
 * margins removes the item difficulties, so items with very different pass rates are compared
 * only with themselves. With one trial per item per side this is McNemar's test (asymptotic
 * for `zAsymptotic`, exact mid-p for `z` and `pValue`).
 *
 * The exact null distribution of the total "after" events is the convolution of the per-item
 * hypergeometrics.
 */
export function cmhTest(before: ItemCounts, after: ItemCounts): CmhResult {
  const strata: [number, Float64Array][] = [];
  let observed = 0;
  let width = 0;
  let deviation = 0;
  let variance = 0;
  for (const id in after) {
    const a = after[id];
    const b = before[id];
    if (!b || a.n <= 0 || b.n <= 0) continue;
    const total = a.n + b.n;
    const events = a.k + b.k;
    const h = hypergeometric(a.n, b.n, events);
    if (!h) continue;
    strata.push(h);
    observed += a.k - h[0];
    width += h[1].length - 1;
    deviation += a.k - (a.n * events) / total;
    variance += (a.n * b.n * events * (total - events)) / (total * total * (total - 1));
  }
  if (strata.length === 0) return { z: 0, pValue: 1, zAsymptotic: 0, informativeItems: 0 };

  let dist = new Float64Array(width + 1);
  let next = new Float64Array(width + 1);
  dist[0] = 1;
  let len = 1;
  for (const [, pmf] of strata) {
    next.fill(0, 0, len + pmf.length - 1);
    for (let i = 0; i < len; i++) {
      const di = dist[i];
      if (di === 0) continue;
      for (let j = 0; j < pmf.length; j++) next[i + j] += di * pmf[j];
    }
    len += pmf.length - 1;
    [dist, next] = [next, dist];
  }
  let below = 0;
  for (let i = 0; i < observed; i++) below += dist[i];
  let above = 0;
  for (let i = len - 1; i > observed; i--) above += dist[i];
  const lower = below + dist[observed] / 2;
  const upper = above + dist[observed] / 2;
  const z = upper <= lower ? upperToZ(upper) : -upperToZ(lower);
  return {
    z,
    pValue: Math.min(1, 2 * Math.min(lower, upper)),
    zAsymptotic: deviation / Math.sqrt(variance),
    informativeItems: strata.length,
  };
}

export interface ItemMover {
  itemId: string;
  before: { n: number; k: number };
  after: { n: number; k: number };
  /** Change in the item's rate, after − before. */
  delta: number;
  /** Signed exact normal score for this item alone (Fisher's exact test, mid-p). */
  z: number;
}

/**
 * Items with the strongest individual evidence of change, strongest first. Ranked by the item's
 * own exact z rather than its raw delta, because with three trials a raw delta of 2/3 is common
 * noise on a mid-difficulty item but alarming on one that never fails.
 */
export function itemMovers(before: ItemCounts, after: ItemCounts, limit: number): ItemMover[] {
  const [b, a] = commonItems(before, after);
  const movers: ItemMover[] = [];
  for (const id in a) {
    movers.push({
      itemId: id,
      before: { n: b[id].n, k: b[id].k },
      after: { n: a[id].n, k: a[id].k },
      delta: a[id].k / a[id].n - b[id].k / b[id].n,
      z: cmhTest({ [id]: b[id] }, { [id]: a[id] }).z,
    });
  }
  movers.sort(
    (x, y) =>
      Math.abs(y.z) - Math.abs(x.z) || Math.abs(y.delta) - Math.abs(x.delta) || (x.itemId < y.itemId ? -1 : 1),
  );
  return movers.slice(0, limit);
}
