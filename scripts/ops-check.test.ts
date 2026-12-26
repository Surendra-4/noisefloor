import { describe, expect, it } from 'vitest';
import { freshnessProblem, type Model } from './ops-check';

const at = (time: string) => new Date(`2026-12-26T${time}Z`);

/** One tracked model for each day given; null is a model without a scored answer so far. */
const models = (...days: (string | null)[]): Model[] => days.map((day, i) => ({ id: `lab/model-${i + 1}`, active: true, latest: { quality: day === null ? null : { day } } }));

describe('freshnessProblem', () => {
  it('accepts yesterday until the cut-off hour', () => {
    expect(freshnessProblem(models('2026-12-25'), at('00:00:00'), 14)).toBeNull();
    expect(freshnessProblem(models('2026-12-25'), at('13:59:59'), 14)).toBeNull();
  });

  it('expects today from the cut-off hour on', () => {
    expect(freshnessProblem(models('2026-12-25'), at('14:00:00'), 14)).toMatch(/only 0 of 1 models have readings for 2026-12-26/);
    expect(freshnessProblem(models('2026-12-26'), at('14:00:00'), 14)).toBeNull();
  });

  it('never accepts older days, and accepts today early', () => {
    expect(freshnessProblem(models('2026-12-24'), at('05:00:00'), 14)).toMatch(/readings for 2026-12-25/);
    expect(freshnessProblem(models('2026-12-26'), at('05:00:00'), 14)).toBeNull();
  });

  it('goes back over a month and a year', () => {
    expect(freshnessProblem(models('2026-12-31'), new Date('2027-01-01T03:00:00Z'), 14)).toBeNull();
    expect(freshnessProblem(models('2026-12-30'), new Date('2027-01-01T03:00:00Z'), 14)).toMatch(/readings for 2026-12-31/);
  });

  it('follows the cut-off it is given', () => {
    expect(freshnessProblem(models('2026-12-25'), at('09:00:00'), 9)).toMatch(/readings for 2026-12-26/);
  });

  it('accepts half of the models being stale', () => {
    expect(freshnessProblem(models('2026-12-26', '2026-12-26', '2026-12-25', null), at('15:00:00'), 14)).toBeNull();
  });

  it('fails when more than half are stale, and names those on one line', () => {
    const problem = freshnessProblem(models('2026-12-26', '2026-12-25', null), at('15:00:00'), 14);
    expect(problem).toBe(
      'only 1 of 3 models have readings for 2026-12-26 (UTC): check the "Daily run" workflow. Stale: lab/model-2 (2026-12-25), lab/model-3 (never)',
    );
  });

  it('leaves out models that are no longer tracked', () => {
    const dropped = models('2026-11-01', '2026-11-01', '2026-11-01').map((m) => ({ ...m, active: false }));
    expect(freshnessProblem([...models('2026-12-26'), ...dropped], at('15:00:00'), 14)).toBeNull();
    expect(freshnessProblem(dropped, at('15:00:00'), 14)).toMatch(/no tracked models/);
  });
});
