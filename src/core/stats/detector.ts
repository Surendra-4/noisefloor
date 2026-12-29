/**
 * The change detector: a causal, deterministic fold over one stream's periods.
 *
 * Per regime: a baseline of earlier valid periods, a one-period z against it, a two-sided
 * tabular CUSUM on that z, single-period anomaly flags, and an alarm that is confirmed by one
 * pooled test of the whole suspected window before it is raised. See `detectStream`.
 */
import { normalUpper, tToZ, tUpperQuantile } from './distributions';
import { cmhTest, itemMovers, rateDifferenceAt, suiteRate, type ItemCounts, type ItemMover } from './rates';

export type Observation =
  | { kind: 'rate'; counts: ItemCounts }
  | { kind: 'scalar'; value: number; n: number }
  | { kind: 'missing' };

type RateObs = Extract<Observation, { kind: 'rate' }>;
type ScalarObs = Extract<Observation, { kind: 'scalar' }>;
type ValidObs = RateObs | ScalarObs;

export interface Period {
  id: string;
  obs: Observation;
}

export interface DetectOptions {
  /** CUSUM reference value, in standard errors. */
  k: number;
  /** CUSUM alarm threshold. */
  h: number;
  /** |z| at or above which a single period is an anomaly. */
  anomalyZ: number;
  /** Share of h at which the state becomes "watching". */
  watchShare: number;
  /** Valid periods a regime needs before it is monitored (at least 2). */
  minBaseline: number;
  /** Most recent baseline periods used. */
  maxBaseline: number;
}

/** Matches `daily_metrics.state` in src/db/schema.ts. */
export type PeriodState = 'calibrating' | 'stable' | 'watching' | 'alarm' | 'insufficient';

export interface PeriodResult {
  id: string;
  /** Suite rate (rate streams) or the observed value (scalar streams); null when missing. */
  value: number | null;
  /** 95% interval for the suite rate; null for scalars and missing periods. */
  low: number | null;
  high: number | null;
  n: number;
  /** Baseline level the period was compared with; null while calibrating. */
  baseline: number | null;
  /** Normal score of the period against the baseline, after the dispersion correction. */
  z: number | null;
  cusumHi: number | null;
  cusumLo: number | null;
  state: PeriodState;
  anomaly: boolean;
}

/** Matches `change_events.kind` (shift, anomaly) in src/db/schema.ts. */
export interface DetectedEvent {
  kind: 'shift' | 'anomaly';
  direction: 'up' | 'down';
  /** Estimated first period of the change. */
  onsetId: string;
  detectedId: string;
  /** Baseline level and level over onset..detected. Rates: suite rate over the items on both sides. */
  before: number;
  after: number;
  delta: number;
  /** 95% interval for delta. */
  low: number;
  high: number;
  pValue: number;
  z: number;
  /** Samples behind `before` and `after`. */
  nBefore: number;
  nAfter: number;
  /** Rate streams: the items with the strongest individual evidence of change. */
  movers?: ItemMover[];
}

/** The pooled comparison of a window of periods against the baseline. */
type Evidence = Omit<DetectedEvent, 'kind' | 'direction' | 'onsetId' | 'detectedId' | 'pValue'>;

interface Member {
  id: string;
  obs: ValidObs;
}

interface Baseline {
  admit(member: Member, phiZ: number | null): void;
  size(): number;
  /** One period against the baseline: adjusted z, the raw z kept for dispersion estimates, the baseline level. */
  score(obs: ValidObs): { z: number; phiZ: number | null; level: number | null };
  /** Several periods pooled against the baseline with those periods left out of it. */
  test(window: Member[]): Evidence;
}

/** A single period may move a CUSUM arm by at most this share of h, so one period alone never alarms but two can. */
export const CAP_SHARE = 0.6;
export const MOVERS = 5;
const CONFIDENCE_TAIL = 0.025;

/**
 * Rate baseline. A period is compared with the pooled baseline by the exact conditional CMH test
 * (exact because a ceiling suite has a handful of failures a day, where the normal approximation
 * badly understates tail probabilities).
 *
 * Day-to-day variation can exceed binomial. The dispersion φ is estimated from the one-step z of
 * earlier periods (each scored against the baseline of its day; zero for a period that repeated a
 * baseline without variation exactly), clamped at φ ≥ 1, and z/√φ is
 * referred to Student's t with one degree of freedom per period: as φ grows, z/√max(1, φ̂) tends
 * to a t variate, so the t reference keeps the test valid for every φ ≥ 1 (quasi-likelihood
 * dispersion: McCullagh & Nelder 1989, §4.5).
 *
 * The variation beyond binomial has an unknown shape (a day-level effect on the logit, for one,
 * moves failure counts multiplicatively, so bad days stray further than good days), so it is
 * assumed no heavier-tailed than Student's t₁₀. With a share s = (φ−1)/φ of the variance coming
 * from it, the excess kurtosis of z/√φ is at most s²·6/(10−4), matched by a t with 4 + 6/s²
 * degrees of freedom scaled to unit variance (combined with the estimation degrees of freedom as
 * 1/df = 1/(4 + 6/s²) + 1/periods). That reference is heavier in the tail but narrower in the
 * body than the plain one, so each z takes whichever of the two gives it the larger p-value.
 * In the audit, the plain t reference let one-sided drops through about twice as often as allowed
 * at φ ≈ 4; with this one the far tail stayed under nominal at φ ≈ 1.8 and φ ≈ 4. Assuming t₅
 * instead also held, but cut a 15-point overnight drop at φ ≈ 1.4 from z ≈ 7 to 4.5. (Estimating
 * φ separately per sign also held, but halved the degrees of freedom and with them the power early
 * in a regime.)
 */
export const EXCESS_TAIL_DF = 10;
const NONE = new Set<string>();

/** target += sign × counts, item by item. */
function add(target: ItemCounts, counts: ItemCounts, sign: 1 | -1) {
  for (const id in counts) {
    const t = (target[id] ??= { n: 0, k: 0 });
    t.n += sign * counts[id].n;
    t.k += sign * counts[id].k;
  }
}

function rateBaseline(maxBaseline: number): Baseline {
  const entries: { id: string; counts: ItemCounts; phiZ: number | null }[] = [];
  const pooled: ItemCounts = {};
  /**
   * Dispersion φ, and the two t references z/√φ is judged against: [df, scale] for a
   * normal-shaped excess (estimation noise only) and for a t₁₀-shaped one.
   */
  const reference = (left: Set<string>) => {
    let sum = 0;
    let periods = 0;
    for (const e of entries) {
      if (e.phiZ === null || left.has(e.id)) continue;
      sum += e.phiZ * e.phiZ;
      periods++;
    }
    const phi = periods > 0 ? Math.max(1, sum / periods) : 1;
    const df = Math.max(1, periods);
    const shapeDf = 4 + (EXCESS_TAIL_DF - 4) * (phi / (phi - 1)) ** 2; // Infinity when φ = 1
    return {
      phi,
      references: [
        [df, 1],
        [1 / (1 / shapeDf + 1 / df), 1 / Math.sqrt(1 - 2 / shapeDf)],
      ],
    };
  };
  const adjust = (z: number, left: Set<string>) => {
    const { phi, references } = reference(left);
    const scores = references.map(([df, scale]) => tToZ((Math.abs(z) / Math.sqrt(phi)) * scale, df));
    return Math.sign(z) * Math.min(...scores);
  };
  return {
    admit({ id, obs }, phiZ) {
      const { counts } = obs as RateObs;
      entries.push({ id, counts, phiZ });
      add(pooled, counts, 1);
      if (entries.length > maxBaseline) add(pooled, entries.shift()!.counts, -1);
    },
    size: () => entries.length,
    score(obs) {
      const { counts } = obs as RateObs;
      const test = cmhTest(pooled, counts);
      const shared: ItemCounts = {};
      for (const id in counts) if (counts[id].n > 0 && pooled[id]?.n > 0) shared[id] = pooled[id];
      const comparable = Object.keys(shared).length > 0;
      return {
        z: adjust(test.z, NONE),
        // No informative item means every shared item gave the result it has always given (all passes,
        // or all failures): the period repeated the baseline exactly, which is a deviation of zero and
        // not a missing score. Left out, a suite that passes everything would have no periods in its
        // dispersion estimate, its first bad period would be judged on one degree of freedom, scored
        // as ordinary and taken into the baseline, and the drop would never be flagged.
        phiZ: test.informativeItems > 0 ? test.z : comparable ? 0 : null,
        level: comparable ? suiteRate(shared).rate : null,
      };
    },
    test(window) {
      const left = new Set(window.map((m) => m.id));
      const after: ItemCounts = {};
      for (const { obs } of window) add(after, (obs as RateObs).counts, 1);
      let base = pooled;
      if (entries.some((e) => left.has(e.id))) {
        base = {};
        add(base, pooled, 1);
        for (const e of entries) if (left.has(e.id)) add(base, e.counts, -1);
      }
      const { phi, references } = reference(left);
      const critical = Math.max(...references.map(([df, scale]) => (Math.sqrt(phi) * tUpperQuantile(CONFIDENCE_TAIL, df)) / scale));
      const diff = rateDifferenceAt(base, after, critical);
      return {
        before: diff.before,
        after: diff.after,
        delta: diff.delta,
        low: diff.low,
        high: diff.high,
        z: adjust(cmhTest(base, after).z, left),
        nBefore: diff.nBefore,
        nAfter: diff.nAfter,
        movers: itemMovers(base, after, MOVERS),
      };
    },
  };
}

/** Heaviest tail the scalar noise model allows: Student's t with 5 degrees of freedom. */
const TAIL_DF = 5;
/** Asymptotic efficiency of the MAD relative to the standard deviation at the normal (Huber 1981, §5.5). */
const MAD_EFFICIENCY = 0.37;
/** Variance of t₅ noise in units of its 1.4826·MAD: (5/3) / (1.4826·t₅(0.75))². */
const TAIL_VARIANCE = TAIL_DF / (TAIL_DF - 2) / (1.4826 * tUpperQuantile(0.25, TAIL_DF)) ** 2;
/** Variance of a sample median relative to a mean at the normal: π/2. */
const MEDIAN_VARIANCE = Math.PI / 2;

const median = (sorted: number[]) => {
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : 0.5 * (sorted[m - 1] + sorted[m]);
};

/**
 * Scalar baseline: location = median, scale = 1.4826·MAD (falling back to the mean absolute
 * deviation, then to a relative epsilon, when most values tie).
 *
 * The robust z is referred to a Student-t whose degrees of freedom combine the assumed tail
 * (t₅, so day-level spikes are expected) with the sampling noise of a MAD from m values (worth
 * about 0.37·(m−1) degrees of freedom), as 1/df = 1/5 + 1/(0.37·(m−1)); this is the self-starting
 * idea of Hawkins (1987) with a heavy-tailed reference. Both z and its reference are measured in
 * MAD units: the t's own MAD-to-scale factor, 1.4826·t_df(0.75), converts between them.
 */
function scalarBaseline(maxBaseline: number, capZ: number): Baseline {
  const entries: { id: string; value: number; n: number }[] = [];
  let cached: ReturnType<typeof summarise> | null = null;
  const summarise = (values: number[]) => {
    const m = values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const location = median(sorted);
    const deviations = sorted.map((v) => Math.abs(v - location));
    const meanDeviation = deviations.reduce((s, d) => s + d, 0) / m;
    const scale = Math.max(
      1.4826 * median(deviations.sort((a, b) => a - b)),
      1.2533 * meanDeviation,
      Number.EPSILON * Math.max(1, Math.abs(location)),
    );
    const df = 1 / (1 / TAIL_DF + 1 / (MAD_EFFICIENCY * (m - 1)));
    return { m, location, scale, df, factor: 1.4826 * tUpperQuantile(0.25, df) };
  };
  return {
    admit({ id, obs }) {
      const { value, n } = obs as ScalarObs;
      entries.push({ id, value, n });
      if (entries.length > maxBaseline) entries.shift();
      cached = null;
    },
    size: () => entries.length,
    score(obs) {
      const s = (cached ??= summarise(entries.map((e) => e.value)));
      const r = ((obs as ScalarObs).value - s.location) / (s.scale * Math.sqrt(1 + MEDIAN_VARIANCE / s.m));
      return { z: tToZ(r * s.factor, s.df), phiZ: null, level: s.location };
    },
    test(window) {
      const left = new Set(window.map((m) => m.id));
      const kept = entries.filter((e) => !left.has(e.id));
      const s = summarise(kept.map((e) => e.value));
      const w = window.length;
      // One period: the same heavy-tailed reference as `score`. Several: each residual is
      // winsorised where its own z would reach the CUSUM cap (so one spike cannot carry the
      // window), the mean is standardised by the t₅ noise variance, and only the MAD's sampling
      // noise remains for the t reference, since averaging thins the tails of the noise itself.
      const single = w === 1;
      const clip = single ? Infinity : tUpperQuantile(normalUpper(capZ), s.df) / s.factor;
      let sum = 0;
      for (const { obs } of window) sum += Math.max(-clip, Math.min(clip, ((obs as ScalarObs).value - s.location) / s.scale));
      const se = Math.sqrt((single ? 1 : TAIL_VARIANCE) / w + MEDIAN_VARIANCE / s.m);
      const df = single ? s.df : MAD_EFFICIENCY * (s.m - 1);
      const factor = single ? s.factor : 1;
      const delta = (sum / w) * s.scale;
      const half = (tUpperQuantile(CONFIDENCE_TAIL, df) / factor) * s.scale * se;
      return {
        before: s.location,
        after: s.location + delta,
        delta,
        low: delta - half,
        high: delta + half,
        z: tToZ((sum / w / se) * factor, df),
        nBefore: kept.reduce((n, e) => n + e.n, 0),
        nAfter: window.reduce((n, { obs }) => n + (obs as ScalarObs).n, 0),
      };
    },
  };
}

interface Scored extends Member {
  z: number;
  phiZ: number | null;
  anomaly: boolean;
  joined: boolean;
}

/**
 * Maximum-likelihood start of a step change inside an alarm window: the s maximising
 * Σ_{j≥s} x_j / √(w − s) for a mean shift of unknown size (Hinkley 1970, Biometrika 57). The
 * CUSUM's own estimate, the period after the arm last left zero, runs early whenever noise had
 * already lifted the arm before the change, and a too-early onset would seed the new regime's
 * baseline with old-level periods.
 */
function changeStart(xs: number[]): number {
  let best = -Infinity;
  let start = 0;
  let sum = 0;
  for (let s = xs.length - 1; s >= 0; s--) {
    sum += xs[s];
    const score = sum / Math.sqrt(xs.length - s);
    if (score >= best) {
      best = score;
      start = s;
    }
  }
  return start;
}

/**
 * Runs the detector over a stream. Results for period t depend only on periods ≤ t, so a longer
 * history never rewrites earlier results or events.
 *
 * - The first `minBaseline` valid periods of a regime calibrate it (no z, no alarms).
 * - Each later period gets a z against the baseline and feeds a two-sided tabular CUSUM
 *   (Page 1954) with reference k; one period's step is capped at k + 0.6h.
 * - Each scored period joins the baseline at once (the self-starting scheme of Hawkins 1987),
 *   except while the stream is watching (an arm at or above watchShare·h): then the baseline is
 *   held and those periods join only when both arms are back below that level, so a change that
 *   has become visible cannot dilute its own baseline. Anomalous periods never join. (Holding the
 *   baseline whenever an arm was above zero, as first designed, held it most of the time under no
 *   change and left the dispersion estimate short of every current excursion, biased low.)
 * - When an arm crosses h, the window from the maximum-likelihood onset (within the periods since
 *   the arm last left zero) is re-tested as one pooled comparison against the baseline without
 *   those periods, and the alarm stands only if √w·z_window − k·w still exceeds h; otherwise
 *   the arm is set to that corrected value. The
 *   per-period z's of a window share one dispersion estimate (and, while watching, one held
 *   baseline), so their sum varies more than a sum of independent z's. Without this check the
 *   audit's in-control run length at h = 4 fell to 0.89 of the CUSUM theory on the public suite
 *   and 0.65 with day-level effects; with it, 1.5 and 2.1. Periods of an unconfirmed window keep
 *   their place: those that already joined the baseline stay, held ones join once the stream
 *   stops watching, and the corrected arm keeps accumulating if the move continues. A window
 *   with exactly one anomalous period is re-tested without it; with it in, a single extreme day
 *   plus ordinary noise afterwards completed a shift alarm within 30 days in about 5% of one-day
 *   drops (public suite) and up to 16% (small monitor).
 * - A confirmed alarm emits a shift event dated at that onset and starts a new regime there,
 *   whose calibration includes the onset..alarm periods.
 * - |z| ≥ anomalyZ marks the period anomalous and emits an anomaly event the same period,
 *   whatever happens next, unless the same-direction arm was already watching.
 */
export function detectStream(
  periods: Period[],
  options: DetectOptions,
): { periods: PeriodResult[]; events: DetectedEvent[] } {
  const { k, h, anomalyZ, watchShare, minBaseline, maxBaseline } = options;
  if (!(minBaseline >= 2 && maxBaseline >= minBaseline && h > 0 && k >= 0)) {
    throw new RangeError('detectStream: need minBaseline ≥ 2, maxBaseline ≥ minBaseline, h > 0, k ≥ 0');
  }
  const cap = k + CAP_SHARE * h;
  const results: PeriodResult[] = [];
  const events: DetectedEvent[] = [];
  let kind: ValidObs['kind'] | null = null;
  let baseline: Baseline | null = null;
  /** Scored periods since both arms were last at zero. */
  let excursion: Scored[] = [];
  let hi = 0;
  let lo = 0;
  let hiFrom = 0;
  let loFrom = 0;

  const startRegime = (seed: Member[]) => {
    const b = kind === 'rate' ? rateBaseline(maxBaseline) : scalarBaseline(maxBaseline, cap);
    for (const m of seed) b.admit(m, b.size() > 0 ? b.score(m.obs).phiZ : null);
    return b;
  };
  const emit = (eventKind: DetectedEvent['kind'], onsetId: string, detectedId: string, e: Evidence) =>
    events.push({
      kind: eventKind,
      direction: e.z > 0 ? 'up' : 'down',
      onsetId,
      detectedId,
      ...e,
      pValue: Math.min(1, 2 * normalUpper(Math.abs(e.z))),
    });

  for (const { id, obs } of periods) {
    if (obs.kind === 'missing') {
      results.push({ id, value: null, low: null, high: null, n: 0, baseline: null, z: null, cusumHi: null, cusumLo: null, state: 'insufficient', anomaly: false });
      continue;
    }
    kind ??= obs.kind;
    if (obs.kind !== kind) throw new TypeError(`detectStream: period ${id} is ${obs.kind}, stream is ${kind}`);
    baseline ??= startRegime([]);
    let shown: Pick<PeriodResult, 'value' | 'low' | 'high' | 'n'>;
    if (obs.kind === 'rate') {
      const s = suiteRate(obs.counts);
      shown = { value: s.rate, low: s.low, high: s.high, n: s.n };
    } else {
      shown = { value: obs.value, low: null, high: null, n: obs.n };
    }

    if (baseline.size() < minBaseline) {
      baseline.admit({ id, obs }, baseline.size() > 0 ? baseline.score(obs).phiZ : null);
      results.push({ id, ...shown, baseline: null, z: null, cusumHi: null, cusumLo: null, state: 'calibrating', anomaly: false });
      continue;
    }

    const { z, phiZ, level } = baseline.score(obs);
    const anomaly = Math.abs(z) >= anomalyZ;
    // A sharp period that continues a move the chart is already watching in the same direction is
    // reported through that move (a shift event), not as a separate one-period anomaly.
    if (anomaly && (z > 0 ? hi : lo) < watchShare * h) emit('anomaly', id, id, baseline.test([{ id, obs }]));
    excursion.push({ id, obs, z, phiZ, anomaly, joined: false });

    const step = Math.max(-cap, Math.min(cap, z));
    hi = Math.max(0, hi + step - k);
    lo = Math.max(0, lo - step - k);
    if (hi === 0) hiFrom = excursion.length;
    if (lo === 0) loFrom = excursion.length;

    let alarmWindow: Scored[] | null = null;
    for (const dir of [1, -1] as const) {
      if ((dir > 0 ? hi : lo) <= h) continue;
      const window = excursion.slice(dir > 0 ? hiFrom : loFrom);
      const changed = window.slice(changeStart(window.map((p) => dir * p.z)));
      // A lone anomalous period sits out the confirmation: one extreme day followed by ordinary
      // ones must not carry a sustained shift. Two or more stay in, since two extreme periods may.
      const anomalies = changed.filter((p) => p.anomaly).length;
      const tested = anomalies === 1 && changed.length > 1 ? changed.filter((p) => !p.anomaly) : changed;
      const corrected = Math.max(0, dir * baseline.test(tested).z * Math.sqrt(tested.length) - k * tested.length);
      if (dir > 0) hi = corrected;
      else lo = corrected;
      if (corrected > h) {
        emit('shift', changed[0].id, id, baseline.test(changed));
        alarmWindow = changed;
        break;
      }
      if (corrected === 0) {
        if (dir > 0) hiFrom = excursion.length;
        else loFrom = excursion.length;
      }
    }

    const watching = Math.max(hi, lo) >= watchShare * h;
    const state: PeriodState = alarmWindow ? 'alarm' : watching ? 'watching' : 'stable';
    results.push({ id, ...shown, baseline: level, z, cusumHi: hi, cusumLo: lo, state, anomaly });

    if (alarmWindow) {
      baseline = startRegime(alarmWindow);
      hi = lo = 0;
    } else if (!watching) {
      for (const p of excursion) {
        if (p.joined || p.anomaly) continue;
        baseline.admit(p, p.phiZ);
        p.joined = true;
      }
    }
    if (hi === 0 && lo === 0) {
      excursion = [];
      hiFrom = loFrom = 0;
    }
  }
  return { periods: results, events };
}

