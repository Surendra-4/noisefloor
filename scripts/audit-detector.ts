/**
 * Simulation audit of the change detector. Writes src/core/stats/audit-report.json, which the
 * methodology page displays.
 *
 *   pnpm audit:detector              full audit (about ten minutes on 8 idle cores)
 *   AUDIT_SCALE=0.1 pnpm audit:detector   a tenth of the replicates, for a quick look
 *
 * Every job carries its own seed, so the report is identical however many worker processes run.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { detectConfig, monitorSensitivity, runConfig } from '../src/config/monitoring';
import { cusumArl0, detectionPower, thresholdsForBudget, type BudgetInput } from '../src/core/stats/cusum';
import { detectStream, type DetectOptions, type Period } from '../src/core/stats/detector';
import { normalUpper } from '../src/core/stats/distributions';
import { rateDifference, suiteRate, type ItemCounts } from '../src/core/stats/rates';
import {
  createRng,
  gaussian,
  logitShiftFor,
  rateStream,
  scalarStream,
  shiftedMean,
  suites,
  type Change,
  type RateProfile,
  type Rng,
  type ScalarNoise,
} from '../src/core/stats/simulate';

const SEED = 20261220;
const SCALE = Number(process.env.AUDIT_SCALE ?? 1);
const reps = (n: number) => Math.max(1, Math.round(n * SCALE));

// ───────────────────────────── Profiles ─────────────────────────────

type StreamSpec = { type: 'rate'; profile: RateProfile } | { type: 'scalar'; noise: ScalarNoise };

const { k, watchShare, maxBaseline } = detectConfig;
/** The public profiles simulate the suite at the configured number of repeats per item. */
const T = runConfig.repsPerItem;
const perDay = `${T} ${T === 1 ? 'trial' : 'trials'} per day`;
const publicBudget: BudgetInput = { streams: detectConfig.streamBudget, periodsPerYear: 365, falseAlarmsPerYear: detectConfig.falseAlarmsPerYear, k };
const monitorBudget: BudgetInput = { streams: 1, periodsPerYear: 1000, falseAlarmsPerYear: monitorSensitivity.medium, k };
const publicThresholds = thresholdsForBudget(publicBudget);
const monitorThresholds = thresholdsForBudget(monitorBudget);

const rateOptions = (t: { h: number; anomalyZ: number }): DetectOptions => ({
  k,
  ...t,
  watchShare,
  minBaseline: detectConfig.minBaselineRate,
  maxBaseline,
});
const scalarOptions = (t: { h: number; anomalyZ: number }): DetectOptions => ({
  ...rateOptions(t),
  minBaseline: detectConfig.minBaselineScalar,
});

const profiles = {
  public: {
    description: `Public suite: 120 items × ${perDay}. Items: 20 always pass, 40 spread over [0.95, 0.995], 36 over [0.70, 0.94], 24 over [0.20, 0.65].`,
    spec: { type: 'rate', profile: { probs: suites.public, trials: T, daySd: 0 } },
    budget: publicBudget,
  },
  ceiling: {
    description: `Ceiling suite: 120 items × ${perDay}; 12 always pass, 108 spread over [0.97, 0.998].`,
    spec: { type: 'rate', profile: { probs: suites.ceiling, trials: T, daySd: 0 } },
    budget: publicBudget,
  },
  overdispersed: {
    description: 'Public suite plus a day-level random effect N(0, 0.15²) added to every item logit (variance of the one-day z about 1.8 instead of 1).',
    spec: { type: 'rate', profile: { probs: suites.public, trials: T, daySd: 0.15 } },
    budget: publicBudget,
  },
  overdispersedStrong: {
    description: 'Public suite plus a day-level random effect N(0, 0.3²) on every item logit (variance of the one-day z about 4 instead of 1).',
    spec: { type: 'rate', profile: { probs: suites.public, trials: T, daySd: 0.3 } },
    budget: publicBudget,
  },
  monitor: {
    description: 'Small private monitor: 8 prompts × 3 samples per run, pass probabilities 1, 0.99, 0.98, 0.97, 0.95, 0.9, 0.8, 0.6.',
    spec: { type: 'rate', profile: { probs: suites.monitor, trials: 3, daySd: 0 } },
    budget: monitorBudget,
  },
  monitorOverdispersed: {
    description: 'Small private monitor plus a run-level random effect N(0, 0.3²) on every prompt logit.',
    spec: { type: 'rate', profile: { probs: suites.monitor, trials: 3, daySd: 0.3 } },
    budget: monitorBudget,
  },
  scalarNormal: {
    description: 'Scalar stream (e.g. median log time-to-first-token), Gaussian day-to-day noise.',
    spec: { type: 'scalar', noise: 'normal' },
    budget: publicBudget,
  },
  scalarLognormal: {
    description: 'Scalar stream on the raw scale with lognormal noise exp(0.25·Z): skewed, as a raw latency median would be.',
    spec: { type: 'scalar', noise: 'lognormal' },
    budget: publicBudget,
  },
  scalarT5: {
    description: 'Scalar stream with Student-t (5 df) noise: occasional large spikes.',
    spec: { type: 'scalar', noise: 't5' },
    budget: publicBudget,
  },
} satisfies Record<string, { description: string; spec: StreamSpec; budget: BudgetInput }>;
type ProfileName = keyof typeof profiles;

const thresholdsOf = (name: ProfileName) => (profiles[name].budget === monitorBudget ? monitorThresholds : publicThresholds);
const optionsOf = (name: ProfileName, t = thresholdsOf(name)) =>
  profiles[name].spec.type === 'rate' ? rateOptions(t) : scalarOptions(t);

function simulate(rng: Rng, spec: StreamSpec, length: number, change?: Change): Period[] {
  return spec.type === 'rate' ? rateStream(rng, spec.profile, length, change) : scalarStream(rng, spec.noise, length, change);
}

// ───────────────────────────── Jobs (run in workers) ─────────────────────────────

const ANOMALY_LEVELS = [2, 2.5, 3, 3.5, 4];

type Job =
  | { task: 'null'; profile: ProfileName; h: number; streams: number; length: number; seed: number }
  | { task: 'power'; profile: ProfileName; size: number; blip: boolean; pre: number; post: number; replicates: number; seed: number }
  | { task: 'coverage'; probs: number[]; trials: number; delta: number; replicates: number; seed: number }
  | { task: 'cusum'; h: number; capped: boolean; runs: number; seed: number };

/** Null streams: count shift alarms, anomalies, |z| exceedances and watching periods over monitored periods. */
function runNull(job: Extract<Job, { task: 'null' }>) {
  const rng = createRng(job.seed);
  const options = { ...optionsOf(job.profile), h: job.h };
  let monitored = 0;
  let shifts = 0;
  let anomalies = 0;
  let watching = 0;
  const exceed = ANOMALY_LEVELS.map(() => 0);
  for (let s = 0; s < job.streams; s++) {
    const result = detectStream(simulate(rng, profiles[job.profile].spec, job.length), options);
    for (const p of result.periods) {
      if (p.z === null) continue;
      monitored++;
      if (p.state === 'watching') watching++;
      ANOMALY_LEVELS.forEach((level, i) => {
        if (Math.abs(p.z!) >= level) exceed[i]++;
      });
    }
    for (const e of result.events) {
      if (e.kind === 'shift') shifts++;
      else anomalies++;
    }
  }
  return { monitored, shifts, anomalies, watching, exceed };
}

/**
 * Change of `size` starting at period `pre`, for one period (`blip`) or to the end of the stream.
 * Rate profiles: `size` is a drop in mean pass probability, applied as one logit shift to every
 * item. Scalar profiles: `size` is an upward step in noise-scale units.
 */
function runPower(job: Extract<Job, { task: 'power' }>) {
  const rng = createRng(job.seed);
  const { spec } = profiles[job.profile];
  const options = optionsOf(job.profile);
  const shift = spec.type === 'rate' ? logitShiftFor(spec.profile.probs, -job.size) : job.size;
  const change = { start: job.pre, end: job.blip ? job.pre + 1 : job.pre + job.post, logitShift: shift };
  const index = (id: string) => Number(id.slice(1));
  const out = { detected: 0, delays: [] as number[], onsetErrors: [] as number[], falseBefore: 0, anomalyOnDay: 0, shiftAfterBlip: 0 };
  for (let r = 0; r < job.replicates; r++) {
    const { events } = detectStream(simulate(rng, spec, job.pre + job.post, change), options);
    out.falseBefore += events.filter((e) => index(e.detectedId) < job.pre).length;
    out.anomalyOnDay += events.some((e) => e.kind === 'anomaly' && index(e.detectedId) === job.pre) ? 1 : 0;
    const wanted = spec.type === 'rate' ? 'down' : 'up';
    const hit = events.find((e) => e.kind === 'shift' && e.direction === wanted && index(e.detectedId) >= job.pre);
    if (hit && job.blip) out.shiftAfterBlip++;
    if (hit && !job.blip) {
      out.detected++;
      out.delays.push(index(hit.detectedId) - job.pre + 1);
      out.onsetErrors.push(index(hit.onsetId) - job.pre);
    }
  }
  return out;
}

/** Interval coverage of suiteRate (one side) and rateDifference (two sides, true change `delta`). */
function runCoverage(job: Extract<Job, { task: 'coverage' }>) {
  const rng = createRng(job.seed);
  const shift = job.delta === 0 ? 0 : logitShiftFor(job.probs, job.delta);
  const trueBefore = shiftedMean(job.probs, 0);
  const trueDelta = shiftedMean(job.probs, shift) - trueBefore;
  const draw = (offset: number): ItemCounts => {
    const [period] = rateStream(rng, { probs: job.probs, trials: job.trials, daySd: 0 }, 1, { start: 0, end: 1, logitShift: offset });
    return (period.obs as { counts: ItemCounts }).counts;
  };
  let rateHits = 0;
  let diffHits = 0;
  let width = 0;
  for (let r = 0; r < job.replicates; r++) {
    const before = draw(0);
    const s = suiteRate(before);
    if (s.low <= trueBefore && trueBefore <= s.high) rateHits++;
    const d = rateDifference(before, draw(shift));
    if (d.low <= trueDelta && trueDelta <= d.high) diffHits++;
    width += d.high - d.low;
  }
  return { rateHits, diffHits, width, replicates: job.replicates, trueBefore, trueDelta };
}

/** Plain two-sided CUSUM on iid N(0,1) increments: run length to the first alarm. */
function runCusum(job: Extract<Job, { task: 'cusum' }>) {
  const rng = createRng(job.seed);
  const cap = job.capped ? k + 0.6 * job.h : Infinity;
  let total = 0;
  for (let r = 0; r < job.runs; r++) {
    let hi = 0;
    let lo = 0;
    let t = 0;
    while (hi <= job.h && lo <= job.h) {
      const z = Math.max(-cap, Math.min(cap, gaussian(rng)));
      hi = Math.max(0, hi + z - k);
      lo = Math.max(0, lo - z - k);
      t++;
    }
    total += t;
  }
  return { total, runs: job.runs };
}

function runJob(job: Job) {
  switch (job.task) {
    case 'null':
      return runNull(job);
    case 'power':
      return runPower(job);
    case 'coverage':
      return runCoverage(job);
    case 'cusum':
      return runCusum(job);
  }
}

// ───────────────────────────── Orchestration ─────────────────────────────

let seedCounter = 0;
const nextSeed = () => SEED + 7919 * ++seedCounter;

/** Split `total` units into jobs of at most `per` units, each with its own seed. */
function shard<T extends Job>(total: number, per: number, make: (units: number, seed: number) => T): T[] {
  const jobs: T[] = [];
  for (let done = 0; done < total; done += per) jobs.push(make(Math.min(per, total - done), nextSeed()));
  return jobs;
}

async function runAll(jobs: Job[]): Promise<unknown[]> {
  const results: unknown[] = new Array(jobs.length);
  const workers = Math.min(availableParallelism(), jobs.length);
  let next = 0;
  let finished = 0;
  await Promise.all(
    Array.from({ length: workers }, () => {
      const child = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, AUDIT_WORKER: '1' }, execArgv: process.execArgv });
      return new Promise<void>((resolve, reject) => {
        let current = -1;
        const feed = () => {
          if (next >= jobs.length) {
            child.disconnect();
            return resolve();
          }
          current = next++;
          child.send(jobs[current]);
        };
        child.on('message', (result) => {
          results[current] = result;
          finished++;
          if (finished % 25 === 0 || finished === jobs.length) process.stdout.write(`  ${finished}/${jobs.length} jobs\n`);
          feed();
        });
        child.on('error', reject);
        child.on('exit', (code) => {
          if (code !== 0 && code !== null) reject(new Error(`worker exited with code ${code}`));
        });
        feed();
      });
    }),
  );
  return results;
}

// ───────────────────────────── Summaries ─────────────────────────────

const round = (x: number, digits = 4) => (Number.isFinite(x) ? Number(x.toPrecision(digits)) : x);

/** Poisson P(X ≤ x | mean), summed in log space. */
function poissonCdf(x: number, mean: number): number {
  if (mean === 0) return 1;
  let logTerm = -mean;
  let sum = Math.exp(logTerm);
  for (let i = 1; i <= x; i++) {
    logTerm += Math.log(mean / i);
    sum += Math.exp(logTerm);
  }
  return Math.min(1, sum);
}

/** Exact (Garwood 1936) 95% interval for a Poisson mean from an observed count. */
function poissonInterval(count: number): [number, number] {
  const solve = (target: number, x: number) => {
    let lo = 0;
    let hi = count * 3 + 10;
    for (let i = 0; i < 200; i++) {
      const mid = 0.5 * (lo + hi);
      if (poissonCdf(x, mid) > target) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  return [count === 0 ? 0 : solve(0.975, count - 1), solve(0.025, count)];
}

/** Observed false alarms against what the budget allows over the same exposure. */
function againstBudget(count: number, expected: number) {
  const [lo, hi] = poissonInterval(count);
  return { observed: count, allowedByBudget: round(expected), ratio: round(count / expected), ratio95: [round(lo / expected), round(hi / expected)] };
}

const quantile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
const share = (xs: number[], test: (x: number) => boolean) => (xs.length ? round(xs.filter(test).length / xs.length, 3) : null);
const binomialSe = (p: number, n: number) => Math.sqrt((p * (1 - p)) / n);

// ───────────────────────────── Main ─────────────────────────────

async function main() {
  const started = Date.now();
  const nullLength = 1000;
  const nullPlan: { profile: ProfileName; streams: number }[] = [
    { profile: 'public', streams: reps(1200) },
    { profile: 'ceiling', streams: reps(1200) },
    { profile: 'overdispersed', streams: reps(1200) },
    { profile: 'overdispersedStrong', streams: reps(1200) },
    { profile: 'monitor', streams: reps(2000) },
    { profile: 'monitorOverdispersed', streams: reps(2000) },
    { profile: 'scalarNormal', streams: reps(2400) },
    { profile: 'scalarLognormal', streams: reps(2400) },
    { profile: 'scalarT5', streams: reps(2400) },
  ];
  const ladderH = [3, 4, 5, 6];
  const ladderProfiles: ProfileName[] = ['public', 'ceiling', 'overdispersedStrong', 'monitor', 'scalarT5'];
  const onsets = [10, 20, 40, 80];
  const followUp = 30;
  const drops = [0.02, 0.03, 0.05, 0.08, 0.12, 0.2];
  const blips = [0.08, 0.12, 0.2];
  const monitorDrops = [0.05, 0.1, 0.2, 0.3];
  const monitorBlips = [0.2, 0.3, 0.5];
  const ceilingDrops = [0.01, 0.02, 0.03, 0.05];
  const scalarSteps = [1, 2, 4, 8];

  type Tagged = { key: string; job: Job };
  const plan: Tagged[] = [];
  const add = (key: string, jobs: Job[]) => jobs.forEach((job) => plan.push({ key, job }));

  for (const { profile, streams } of nullPlan) {
    add(`null:${profile}`, shard(streams, 25, (n, seed) => ({ task: 'null', profile, h: thresholdsOf(profile).h, streams: n, length: nullLength, seed })));
  }
  for (const profile of ladderProfiles) {
    for (const h of ladderH) {
      add(`ladder:${profile}:${h}`, shard(reps(200), 25, (n, seed) => ({ task: 'null', profile, h, streams: n, length: nullLength, seed })));
    }
  }
  const powerRuns = (profile: ProfileName, sizes: number[], blip: boolean, starts: number[], replicates: number) => {
    for (const pre of starts) {
      for (const size of sizes) {
        add(`power:${profile}:${blip}:${pre}:${size}`, shard(reps(replicates), 100, (n, seed) => ({ task: 'power', profile, size, blip, pre, post: followUp, replicates: n, seed })));
      }
    }
  };
  powerRuns('public', drops, false, onsets, 400);
  powerRuns('public', blips, true, [80], 400);
  powerRuns('monitor', monitorDrops, false, onsets, 1000);
  powerRuns('monitor', monitorBlips, true, [80], 1000);
  powerRuns('overdispersed', drops, false, [80], 400);
  powerRuns('ceiling', ceilingDrops, false, [80], 400);
  powerRuns('scalarNormal', scalarSteps, false, [80], 400);
  powerRuns('scalarT5', scalarSteps, false, [80], 400);

  const coverageSuites = { public: suites.public, ceiling: suites.ceiling, monitor: suites.monitor };
  for (const [name, probs] of Object.entries(coverageSuites)) {
    for (const trials of [1, 3, 5]) {
      for (const delta of [0, -0.05]) {
        add(`coverage:${name}:${trials}:${delta}`, shard(reps(20000), 5000, (n, seed) => ({ task: 'coverage', probs, trials, delta, replicates: n, seed })));
      }
    }
  }
  for (const h of [3, 4, 5]) {
    for (const capped of [false, true]) add(`cusum:${h}:${capped}`, shard(reps(40000), 10000, (n, seed) => ({ task: 'cusum', h, capped, runs: n, seed })));
  }

  console.log(`Running ${plan.length} jobs on up to ${availableParallelism()} workers (scale ${SCALE})`);
  const results = await runAll(plan.map((p) => p.job));
  const byKey = new Map<string, unknown[]>();
  plan.forEach(({ key }, i) => byKey.set(key, [...(byKey.get(key) ?? []), results[i]]));
  const sum = <T extends Record<string, unknown>>(key: string): T => {
    const parts = byKey.get(key) as Record<string, unknown>[];
    const total: Record<string, unknown> = {};
    for (const part of parts) {
      for (const [name, value] of Object.entries(part)) {
        if (typeof value === 'number') total[name] = ((total[name] as number) ?? 0) + value;
        else if (Array.isArray(value) && typeof value[0] === 'number' && name === 'exceed')
          total[name] = value.map((v, i) => (((total[name] as number[]) ?? [])[i] ?? 0) + v);
        else if (Array.isArray(value)) total[name] = [...((total[name] as unknown[]) ?? []), ...value];
      }
    }
    return total as T;
  };

  type NullTotals = { monitored: number; shifts: number; anomalies: number; watching: number; exceed: number[] };
  const nullAudit = nullPlan.map(({ profile, streams }) => {
    const t = sum<NullTotals>(`null:${profile}`);
    const th = thresholdsOf(profile);
    const { budget } = profiles[profile];
    const arl0Target = (budget.streams * budget.periodsPerYear) / budget.falseAlarmsPerYear;
    return {
      profile,
      description: profiles[profile].description,
      budget,
      thresholds: { h: round(th.h), anomalyZ: round(th.anomalyZ), k, arl0Target: round(arl0Target) },
      streams,
      periodsPerStream: nullLength,
      monitoredPeriods: t.monitored,
      streamYears: round(t.monitored / budget.periodsPerYear),
      shiftAlarms: againstBudget(t.shifts, t.monitored / arl0Target),
      anomalies: againstBudget(t.anomalies, t.monitored / arl0Target),
      watchingShare: round(t.watching / t.monitored, 3),
      zExceedances: ANOMALY_LEVELS.map((level, i) => ({
        z: level,
        observedRate: round(t.exceed[i] / t.monitored),
        nominalRate: round(2 * normalUpper(level)),
      })),
    };
  });

  const ladder = ladderProfiles.flatMap((profile) =>
    ladderH.map((h) => {
      const t = sum<NullTotals>(`ladder:${profile}:${h}`);
      const nominal = cusumArl0(h, k);
      const [lo, hi] = poissonInterval(t.shifts);
      return {
        profile,
        h,
        nominalArl0: round(nominal),
        monitoredPeriods: t.monitored,
        alarms: t.shifts,
        observedArl0: round(t.monitored / t.shifts),
        observedOverNominal: round(t.monitored / t.shifts / nominal),
        observedOverNominal95: [round(t.monitored / hi / nominal), round(lo > 0 ? t.monitored / lo / nominal : Infinity)],
      };
    }),
  );

  type PowerTotals = { detected: number; delays: number[]; onsetErrors: number[]; falseBefore: number; anomalyOnDay: number; shiftAfterBlip: number };
  const baselineCounts = (probs: number[]) =>
    Object.fromEntries(probs.map((p, i) => [`i${i}`, { n: 1e6, k: Math.round(p * 1e6) }])) as ItemCounts;
  const sustained = (profile: ProfileName, sizes: number[], starts: number[], replicates: number, unit: string) => {
    const spec = profiles[profile].spec;
    const th = thresholdsOf(profile);
    const theory =
      spec.type === 'rate'
        ? detectionPower({ baseline: baselineCounts(spec.profile.probs), trialsPerItemPerPeriod: spec.profile.trials, h: th.h, k, shifts: sizes })
        : null;
    return {
      profile,
      unit,
      thresholds: { h: round(th.h), anomalyZ: round(th.anomalyZ) },
      sePerPeriod: theory ? round(theory.sePerPeriod) : null,
      followUpPeriods: followUp,
      rows: starts.flatMap((onset) => sizes.map((size, i) => {
        const t = sum<PowerTotals>(`power:${profile}:false:${onset}:${size}`);
        const delays = [...t.delays].sort((a, b) => a - b);
        const n = reps(replicates);
        return {
          startsAfter: onset,
          size,
          replicates: n,
          detectionProbability: round(t.detected / n, 3),
          delay: {
            p10: quantile(delays, 0.1),
            median: quantile(delays, 0.5),
            p90: quantile(delays, 0.9),
            mean: delays.length ? round(delays.reduce((a, b) => a + b, 0) / delays.length, 3) : null,
            theory: theory ? round(theory.delays[i].expectedPeriods, 3) : null,
          },
          onset: {
            exact: share(t.onsetErrors, (e) => e === 0),
            withinOne: share(t.onsetErrors, (e) => Math.abs(e) <= 1),
            withinThree: share(t.onsetErrors, (e) => Math.abs(e) <= 3),
            medianError: quantile([...t.onsetErrors].sort((a, b) => a - b), 0.5),
          },
          falseAlarmsBeforeChange: t.falseBefore,
        };
      })),
    };
  };
  const oneDay = (profile: ProfileName, sizes: number[], replicates: number) =>
    sizes.map((size) => {
      const t = sum<PowerTotals>(`power:${profile}:true:80:${size}`);
      const n = reps(replicates);
      return { size, replicates: n, anomalyFlaggedThatDay: round(t.anomalyOnDay / n, 3), sustainedShiftRaisedWithin30Days: round(t.shiftAfterBlip / n, 3) };
    });

  const power = {
    public: sustained('public', drops, onsets, 400, 'drop in suite pass rate'),
    monitor: sustained('monitor', monitorDrops, onsets, 1000, 'drop in monitor pass rate'),
    overdispersed: sustained('overdispersed', drops, [80], 400, 'drop in suite pass rate'),
    ceiling: sustained('ceiling', ceilingDrops, [80], 400, 'drop in suite pass rate'),
    scalarNormal: sustained('scalarNormal', scalarSteps, [80], 400, 'upward step in noise SDs'),
    scalarT5: sustained('scalarT5', scalarSteps, [80], 400, 'upward step in t5 scale units'),
    oneDayDrop: oneDay('public', blips, 400),
    oneDayDropMonitor: oneDay('monitor', monitorBlips, 1000),
  };

  type CoverageTotals = { rateHits: number; diffHits: number; width: number; replicates: number; trueBefore: number; trueDelta: number };
  const coverage = Object.keys(coverageSuites).flatMap((name) =>
    [1, 3, 5].flatMap((trials) =>
      [0, -0.05].map((delta) => {
        const t = sum<CoverageTotals>(`coverage:${name}:${trials}:${delta}`);
        const parts = byKey.get(`coverage:${name}:${trials}:${delta}`)!.length;
        const rate = t.rateHits / t.replicates;
        const diff = t.diffHits / t.replicates;
        return {
          suite: name,
          trialsPerItem: trials,
          trueMean: round(t.trueBefore / parts),
          trueDelta: round(t.trueDelta / parts),
          replicates: t.replicates,
          suiteRateCoverage: round(rate),
          suiteRateCoverageSe: round(binomialSe(rate, t.replicates), 2),
          rateDifferenceCoverage: round(diff),
          rateDifferenceCoverageSe: round(binomialSe(diff, t.replicates), 2),
          rateDifferenceMeanWidth: round(t.width / t.replicates),
        };
      }),
    ),
  );

  const cusumCheck = [3, 4, 5].flatMap((h) =>
    [false, true].map((capped) => {
      const t = sum<{ total: number; runs: number }>(`cusum:${h}:${capped}`);
      return { h, k, capped, runs: t.runs, simulatedArl0: round(t.total / t.runs), siegmundArl0: round(cusumArl0(h, k)) };
    }),
  );

  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    seed: SEED,
    scale: SCALE,
    runtimeSeconds: Math.round((Date.now() - started) / 1000),
    detector: { k, watchShare, minBaselineRate: detectConfig.minBaselineRate, minBaselineScalar: detectConfig.minBaselineScalar, maxBaseline },
    notes: [
      'False alarms are counted over monitored periods only (calibration periods cannot alarm), and compared with what the budget allows over the same exposure. ratio < 1 means fewer false alarms than the budget; ratio95 is an exact Poisson 95% interval for that ratio.',
      `The budget for public streams is 1 false sustained-shift alarm per year across ${detectConfig.streamBudget} streams, and separately 1 false anomaly per year. Private monitors: 2 false alarms per 1,000 runs (ARL0 500).`,
      'Threshold ladder: the same detector at lower thresholds, where alarms are frequent enough to measure the realised in-control run length precisely. A ratio above 1 at every rung means the detector is more conservative than the CUSUM theory it is calibrated with.',
      'Power: each change starts `startsAfter` periods after the stream (and its first regime) begins; the first minBaseline periods calibrate. Detection is counted within 30 periods of the change. Delays count the periods from the first changed period to the alarm, inclusive (periods are days for public streams and runs for monitors, including in sustainedShiftRaisedWithin30Days). Rate changes are one logit shift applied to every item, sized to move the mean pass probability by the stated amount. theory = detectionPower (Siegmund zero-state ARL, binomial variation, known baseline).',
      'watchingShare: share of monitored null periods in the watching state (an arm at or above half the threshold), during which the baseline is held.',
      'Coverage: nominal 95%. suiteRate uses the binomial bound on the variance of a sum of unequal Bernoulli trials, so it is conservative when item difficulties differ.',
    ],
    nullAudit,
    thresholdLadder: ladder,
    power,
    coverage,
    cusumCheck,
  };
  const path = fileURLToPath(new URL('../src/core/stats/audit-report.json', import.meta.url));
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${path} in ${report.runtimeSeconds}s`);
}

if (process.env.AUDIT_WORKER) {
  process.on('message', (job: Job) => process.send!(runJob(job)));
} else {
  await main();
}
