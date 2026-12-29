import { describe, expect, it } from 'vitest';
import { coverageSentence, publicCoverage } from './coverage';

const real = (firstDay: string | null, lastDay: string | null, active = true) => ({ simulated: false, active, firstDay, lastDay });
const demo = { simulated: true, active: true, firstDay: '2026-01-01', lastDay: '2026-12-24' };

describe('publicCoverage', () => {
  it('is unmeasured with no models, or only simulated ones, or real ones with no run', () => {
    for (const models of [[], [demo], [real(null, null)]]) {
      const c = publicCoverage({ models });
      expect(c.measured).toBe(false);
      expect(c.since).toBeNull();
    }
  });

  it('counts tracked real models with a run, from the first real day to the latest', () => {
    const c = publicCoverage({
      models: [real('2026-12-20', '2026-12-24'), real('2026-12-22', '2026-12-23'), real('2026-12-01', '2026-12-10', false), real(null, null), demo],
    });
    expect(c).toEqual({ measured: true, trackedModels: 2, since: '2026-12-01', latestDay: '2026-12-24', hasSimulated: true });
  });
});

describe('coverageSentence', () => {
  it('keeps the before-first-run sentence until a real model is measured', () => {
    expect(coverageSentence(publicCoverage({ models: [demo] }))).toMatch(/^No real model has been measured yet/);
  });

  it('states the first day and model count after the first real run, singular and plural', () => {
    const twelve = Array.from({ length: 12 }, () => real('2026-12-24', '2026-12-24'));
    expect(coverageSentence(publicCoverage({ models: twelve }))).toBe(
      "The [public results](/models) are real measurements, posted after each daily run. Tracking began on 24 Dec 2026; 12 model APIs are tracked now, and each model's page gives its own first day.",
    );
    expect(coverageSentence(publicCoverage({ models: [real('2026-12-20', '2026-12-24')] }))).toBe(
      'The [public results](/models) are real measurements, posted after each daily run. Tracking began on 20 Dec 2026; 1 model API is tracked now, and its page gives its first day. The latest run was on 24 Dec 2026.',
    );
  });

  it('says simulated models are demo data when they are listed beside real ones', () => {
    expect(coverageSentence(publicCoverage({ models: [real('2026-12-24', '2026-12-24'), demo] }))).toMatch(/Models labelled simulated are demo data/);
  });
});
