import { describe, expect, it } from 'vitest';
import { normalCdf, normalQuantile, studentTUpper, tToZ, tUpperQuantile, upperToZ } from './distributions';

// Reference values computed with mpmath (30 digits) and SciPy 1.17 (norm, t).
describe('normal distribution', () => {
  it('matches published CDF values across the range', () => {
    expect(normalCdf(0)).toBe(0.5);
    expect(normalCdf(-1.96)).toBeCloseTo(0.024997895148220435, 14);
    expect(normalCdf(1)).toBeCloseTo(0.8413447460685429, 14);
    expect(normalCdf(-3) / 1.3498980316300945e-3).toBeCloseTo(1, 11);
    expect(normalCdf(-5) / 2.866515718791939e-7).toBeCloseTo(1, 12);
    expect(normalCdf(-10) / 7.619853024160527e-24).toBeCloseTo(1, 12);
    expect(normalCdf(-37) / 5.725571222524577e-300).toBeCloseTo(1, 9);
  });

  it('inverts the CDF (AS 241) to full precision, including far tails', () => {
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 14);
    expect(normalQuantile(0.5)).toBe(0);
    expect(normalQuantile(1e-10)).toBeCloseTo(-6.361340902404056, 12);
    expect(normalQuantile(1e-300)).toBeCloseTo(-37.0470962993612, 9);
    for (const z of [-30, -8, -3.2, -1, -0.1]) {
      expect(normalQuantile(normalCdf(z))).toBeCloseTo(z, 10);
      expect(upperToZ(normalCdf(z))).toBeCloseTo(-z, 10);
    }
    expect(() => normalQuantile(0)).toThrow(RangeError);
  });

  it('turns tiny tail probabilities into finite scores', () => {
    expect(upperToZ(0.025)).toBeCloseTo(1.959963984540054, 12);
    expect(upperToZ(0)).toBeGreaterThan(38);
    expect(Number.isFinite(upperToZ(0))).toBe(true);
  });
});

describe('Student t', () => {
  it('matches published tail probabilities and quantiles', () => {
    expect(studentTUpper(2, 10)).toBeCloseTo(0.03669401738537028, 12);
    expect(studentTUpper(1, 1)).toBeCloseTo(0.25, 12);
    expect(studentTUpper(-1, 1)).toBeCloseTo(0.75, 12);
    expect(studentTUpper(20, 3) / 1.366016251236558e-4).toBeCloseTo(1, 10);
    expect(tUpperQuantile(0.025, 10)).toBeCloseTo(2.228138851986274, 9);
    expect(tUpperQuantile(0.025, 1)).toBeCloseTo(12.706204736174694, 8);
    expect(tUpperQuantile(0.25, 5)).toBeCloseTo(0.7266868438004227, 9);
  });

  it('maps a t statistic to the normal score with the same tail, shrinking it for few degrees of freedom', () => {
    expect(tToZ(2.228138851986274, 10)).toBeCloseTo(1.959963984540054, 8);
    expect(tToZ(-3, 5)).toBeLessThan(0);
    expect(Math.abs(tToZ(-3, 5))).toBeLessThan(3);
    expect(tToZ(3, 1e6)).toBeCloseTo(3, 4);
  });
});
