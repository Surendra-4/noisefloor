import { describe, expect, test } from 'vitest';
import { monitorDetectConfig } from '@/config/monitoring';
import type { Period } from '@/core/stats/detector';
import { baselineRunIds, detectRuns, monitorBaseline, toPeriod, type RunCounts } from './detection';
import { rng } from './testing';

const PROMPTS = ['a', 'b', 'c'];
const SAMPLES = 5;

/** A run whose prompt `p` passes each of its samples with probability `rate(p)`. */
const run = (rand: () => number, rate: (prompt: string) => number): RunCounts => ({
  planned: PROMPTS.length * SAMPLES,
  valid: PROMPTS.length * SAMPLES,
  items: Object.fromEntries(PROMPTS.map((p) => [p, { n: SAMPLES, k: Array.from({ length: SAMPLES }, () => rand() < rate(p)).filter(Boolean).length }])),
});

/** A monitor's history with stretches at other levels, single bad runs and runs that did not get through. */
function history(seed: number, length: number): Array<{ id: string; counts: RunCounts | null }> {
  const rand = rng(seed);
  let level = 0.95;
  return Array.from({ length }, (_, i) => {
    if (rand() < 0.04) level = 0.4 + rand() * 0.59;
    const dice = rand();
    const counts = dice < 0.05 ? null : run(rand, () => (dice > 0.95 ? level - 0.5 : level));
    return { id: `r${i}`, counts };
  });
}

const SENSITIVITIES = ['low', 'medium', 'high'] as const;

describe('baselineRunIds', () => {
  test('lists the runs the detector compares the next run with, at every step', () => {
    const seen = { watching: 0, anomaly: 0, anomalyLeftStable: 0, alarm: 0, insufficient: 0, trimmed: 0, compared: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const runs = history(seed, 110);
      const periods = runs.map((r) => toPeriod(r.id, r.counts));
      const { periods: results, events } = detectRuns(SENSITIVITIES[seed % 3], periods);
      for (const r of results) {
        if (r.state === 'watching' || r.state === 'alarm' || r.state === 'insufficient') seen[r.state]++;
        if (r.anomaly) seen.anomaly++;
        if (r.anomaly && r.state === 'stable') seen.anomalyLeftStable++;
      }
      for (let end = 1; end < runs.length; end++) {
        const members = new Set(baselineRunIds(results.slice(0, end), events));
        if (members.size === monitorDetectConfig.maxBaseline) seen.trimmed++;
        // The detector does not say which runs it holds, but it does say each prompt's level: ask
        // it with a next run of that prompt alone.
        for (const prompt of PROMPTS) {
          const probe: Period = { id: 'probe', obs: { kind: 'rate', counts: { [prompt]: { n: 1, k: 0 } } } };
          const level = detectRuns(SENSITIVITIES[seed % 3], [...periods.slice(0, end), probe]).periods.at(-1)!.baseline;
          if (level === null) {
            expect(members.size).toBeLessThan(monitorDetectConfig.minBaseline);
            continue;
          }
          seen.compared++;
          const counts = runs.filter((r) => members.has(r.id)).map((r) => r.counts!.items[prompt]);
          const sum = (key: 'n' | 'k') => counts.reduce((total, c) => total + c[key], 0);
          expect(sum('k') / sum('n'), `seed ${seed}, after ${end} runs, prompt ${prompt}`).toBeCloseTo(level, 12);
        }
      }
    }
    // Every rule was exercised.
    for (const [rule, times] of Object.entries(seen)) expect(times, rule).toBeGreaterThan(0);
  }, 120_000);
});

describe('monitorBaseline', () => {
  test('keeps to the sensitivity the reading was worked out with when the setting has changed since', () => {
    // A history on which the two settings hold different runs back.
    for (let seed = 1; seed <= 200; seed++) {
      const runs = history(seed, 30);
      const results = (s: 'low' | 'high') => detectRuns(s, runs.map((r) => toPeriod(r.id, r.counts))).periods;
      const low = results('low');
      const high = results('high');
      const at = low.findIndex((p, i) => p.baseline !== null && high[i].baseline !== null && Math.abs(p.baseline - high[i].baseline!) > 1e-6);
      if (at < 0) continue;

      const reading = { id: runs[at].id, baseline: low[at].baseline };
      const { comparedWith } = monitorBaseline('high', runs.slice(0, at + 1), reading);
      const rates = PROMPTS.map((p) => comparedWith!.get(p)!.k / comparedWith!.get(p)!.n);
      expect(rates.reduce((a, b) => a + b) / rates.length).toBeCloseTo(low[at].baseline!, 10);
      return;
    }
    throw new Error('no history told the two settings apart');
  });

  test('compares a calibrating reading with nothing, and counts the runs so far', () => {
    const rand = rng(1);
    const runs = Array.from({ length: 3 }, (_, i) => ({ id: `r${i}`, counts: run(rand, () => 0.9) }));
    expect(monitorBaseline('medium', runs, { id: 'r2', baseline: null })).toEqual({ runCount: 3, comparedWith: null });
    expect(monitorBaseline('medium', [], null)).toEqual({ runCount: 0, comparedWith: null });
  });
});

/* What /docs/alerts says about single-run alerts: whether a sharp drop raises one depends on how much the monitor has to go on. */
describe('a one-run anomaly for a sharp drop', () => {
  /** Two prompts, one of which stops passing after `quiet` runs; the other keeps passing. */
  const firstBadRun = (samples: number, quiet: number) => {
    const at = (i: number, k: number): Period => ({
      id: `r${i}`,
      obs: { kind: 'rate', counts: { steady: { n: samples, k: samples }, changing: { n: samples, k } } },
    });
    const periods = [at(0, samples - 1), ...Array.from({ length: quiet - 1 }, (_, i) => at(i + 1, samples)), at(quiet, 0)];
    return detectRuns('medium', periods).periods.at(-1)!;
  };

  test('is not raised by a small, new monitor, and is by one with more runs or more samples behind it', () => {
    expect(firstBadRun(5, monitorDetectConfig.minBaseline).anomaly).toBe(false);
    expect(firstBadRun(5, 20).anomaly).toBe(true);
    expect(firstBadRun(15, monitorDetectConfig.minBaseline).anomaly).toBe(true);
  });
});
