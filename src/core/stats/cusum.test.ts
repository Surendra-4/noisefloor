import { describe, expect, it } from 'vitest';
import { cusumArl0, detectionPower, thresholdsForBudget } from './cusum';
import { normalUpper } from './distributions';
import { createRng, gaussian } from './simulate';

describe('cusumArl0', () => {
  it('matches published in-control run lengths for k = 0.5', () => {
    // Two-sided tabular CUSUM: 168 at h = 4 and 465 at h = 5 (the k = 1/2 ARL table in
    // Montgomery, "Introduction to Statistical Quality Control"). The one-sided Markov-chain
    // values, 336 and 930 (Brook & Evans 1972, Biometrika 59), are twice these.
    const within1pct = (x: number, published: number) => expect(Math.abs(x / published - 1)).toBeLessThan(0.01);
    within1pct(cusumArl0(4, 0.5), 168);
    within1pct(cusumArl0(5, 0.5), 465);
    within1pct(2 * cusumArl0(4, 0.5), 336.4);
    within1pct(2 * cusumArl0(5, 0.5), 930);
    expect(cusumArl0(5, 0.5)).toBeGreaterThan(cusumArl0(4, 0.5));
    expect(() => cusumArl0(4, 0)).toThrow(RangeError);
  });

  it('agrees with a simulated two-sided CUSUM on N(0, 1) increments', () => {
    const rng = createRng(3);
    const [h, k, runs] = [3, 0.5, 4000];
    let total = 0;
    for (let r = 0; r < runs; r++) {
      let [hi, lo, t] = [0, 0, 0];
      while (hi <= h && lo <= h) {
        const z = gaussian(rng);
        hi = Math.max(0, hi + z - k);
        lo = Math.max(0, lo - z - k);
        t++;
      }
      total += t;
    }
    expect(total / runs / cusumArl0(h, k)).toBeCloseTo(1, 1);
  });
});

describe('thresholdsForBudget', () => {
  it('spends the public budget exactly', () => {
    const { h, anomalyZ } = thresholdsForBudget({ streams: 50, periodsPerYear: 365, falseAlarmsPerYear: 1, k: 0.5 });
    expect(cusumArl0(h, 0.5)).toBeCloseTo(18250, 3);
    expect(2 * normalUpper(anomalyZ) * 50 * 365).toBeCloseTo(1, 10);
    expect(h).toBeCloseTo(8.6465, 3);
    expect(anomalyZ).toBeCloseTo(4.0342, 3);
  });

  it('gives a private monitor with an ARL₀ of 500 runs a much lower threshold', () => {
    const { h, anomalyZ } = thresholdsForBudget({ streams: 1, periodsPerYear: 1000, falseAlarmsPerYear: 2, k: 0.5 });
    expect(cusumArl0(h, 0.5)).toBeCloseTo(500, 3);
    expect(h).toBeCloseTo(5.063, 2);
    expect(anomalyZ).toBeCloseTo(3.0902, 3);
    expect(() => thresholdsForBudget({ streams: 1, periodsPerYear: 1, falseAlarmsPerYear: 2, k: 0.5 })).toThrow(RangeError);
  });
});

describe('detectionPower', () => {
  it('reports the per-period standard error and Siegmund delays, never under two periods', () => {
    const baseline = { a: { n: 100, k: 50 }, b: { n: 100, k: 50 }, always: { n: 100, k: 100 } };
    const { sePerPeriod, delays } = detectionPower({ baseline, trialsPerItemPerPeriod: 3, h: 5, k: 0.5, shifts: [0.05, -0.1, 1] });
    expect(sePerPeriod).toBeCloseTo(Math.sqrt((2 * 0.25) / 3) / 3, 12);
    const drift = 0.05 / sePerPeriod - 0.5;
    const b = 5 + 1.166;
    expect(delays[0].expectedPeriods).toBeCloseTo((Math.exp(-2 * drift * b) + 2 * drift * b - 1) / (2 * drift * drift), 10);
    expect(delays[1].expectedPeriods).toBeLessThan(delays[0].expectedPeriods);
    expect(delays[2].expectedPeriods).toBe(2);
  });
});
