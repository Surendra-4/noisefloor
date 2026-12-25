import { describe, expect, it } from 'vitest';
import { cmhTest, itemMovers, rateDifference, suiteRate, wilsonInterval, type ItemCounts } from './rates';
import { createRng, rateStream, suites } from './simulate';

const choose = (n: number, k: number) => {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
};

/** Exact null distribution of the total "after" events by brute-force enumeration (independent of the library). */
function enumerate(before: ItemCounts, after: ItemCounts) {
  let dist = new Map<number, number>([[0, 1]]);
  for (const id of Object.keys(after)) {
    const a = after[id];
    const b = before[id];
    const total = a.n + b.n;
    const events = a.k + b.k;
    const next = new Map<number, number>();
    for (let x = 0; x <= a.n; x++) {
      const p = (choose(events, x) * choose(total - events, a.n - x)) / choose(total, a.n);
      if (!(p > 0)) continue;
      for (const [s, q] of dist) next.set(s + x, (next.get(s + x) ?? 0) + p * q);
    }
    dist = next;
  }
  return dist;
}

describe('wilsonInterval', () => {
  it('matches published Wilson intervals', () => {
    // Newcombe (1998a), Statist. Med. 17, Table I.
    const half = wilsonInterval(5, 10);
    expect(half.low).toBeCloseTo(0.2366, 4);
    expect(half.high).toBeCloseTo(0.7634, 4);
    const none = wilsonInterval(0, 10);
    expect(none.low).toBe(0);
    expect(none.high).toBeCloseTo(0.2775, 4);
    expect(wilsonInterval(10, 10).low).toBeCloseTo(0.7225, 4);
    const wider = wilsonInterval(5, 10, 0.99);
    expect(wider.low).toBeLessThan(half.low);
  });
});

describe('suiteRate', () => {
  it('weights items equally and, with equal trials, is Wilson on the pooled counts', () => {
    const counts = { a: { n: 3, k: 3 }, b: { n: 3, k: 1 }, c: { n: 3, k: 2 } };
    const s = suiteRate(counts);
    expect(s.rate).toBeCloseTo(6 / 9, 12);
    expect(s).toMatchObject({ n: 9, items: 3, ...wilsonInterval(6, 9) });
    const unequal = suiteRate({ a: { n: 1, k: 1 }, b: { n: 4, k: 0 }, gone: { n: 0, k: 0 } });
    expect(unequal.rate).toBe(0.5);
    expect(unequal.items).toBe(2);
    expect(() => suiteRate({})).toThrow(RangeError);
  });

  it('keeps nominal coverage with one trial per item and at the ceiling', () => {
    const rng = createRng(1);
    for (const [probs, trials] of [
      [suites.public, 1],
      [suites.ceiling, 3],
      [suites.monitor, 3],
    ] as const) {
      const truth = probs.reduce((a, b) => a + b, 0) / probs.length;
      let hits = 0;
      const reps = 2000;
      for (let r = 0; r < reps; r++) {
        const [p] = rateStream(rng, { probs: [...probs], trials, daySd: 0 }, 1);
        const s = suiteRate((p.obs as { counts: ItemCounts }).counts);
        if (s.low <= truth && truth <= s.high) hits++;
      }
      expect(hits / reps).toBeGreaterThan(0.935);
    }
  });
});

describe('rateDifference', () => {
  it("reduces to Newcombe's hybrid score interval for a single item", () => {
    // Newcombe (1998b), Statist. Med. 17, Table II, example (a): 56/70 − 48/80, method 10.
    const d = rateDifference({ x: { n: 80, k: 48 } }, { x: { n: 70, k: 56 } });
    expect(d.delta).toBeCloseTo(0.2, 12);
    expect(d.low).toBeCloseTo(0.0524, 4);
    expect(d.high).toBeCloseTo(0.3339, 4);
  });

  it('compares only items present on both sides', () => {
    const d = rateDifference({ a: { n: 3, k: 3 }, b: { n: 3, k: 0 } }, { a: { n: 3, k: 0 }, c: { n: 3, k: 3 } });
    expect(d).toMatchObject({ before: 1, after: 0, delta: -1, items: 1, nBefore: 3, nAfter: 3 });
    expect(d.high).toBeLessThan(0);
  });
});

describe('cmhTest', () => {
  // Mantel (1963) penicillin data as in R's ?mantelhaen.test: 5 strata, "after" = injection
  // without delay, events = cured. R reports X² = 3.9286 (continuity corrected) and an exact
  // conditional p = 0.03994 (S = 16).
  const delayed = { s1: { n: 5, k: 0 }, s2: { n: 6, k: 0 }, s3: { n: 6, k: 2 }, s4: { n: 6, k: 6 }, s5: { n: 5, k: 5 } };
  const immediate = { s1: { n: 6, k: 0 }, s2: { n: 6, k: 3 }, s3: { n: 6, k: 6 }, s4: { n: 6, k: 5 }, s5: { n: 2, k: 2 } };

  it('reproduces the textbook CMH statistic and the exact conditional distribution', () => {
    const r = cmhTest(delayed, immediate);
    // Conditional variance of the statistic, Σ n₁n₂m(N−m)/(N²(N−1)), for the corrected X².
    let variance = 0;
    for (const id of Object.keys(immediate)) {
      const [a, b] = [immediate[id as keyof typeof immediate], delayed[id as keyof typeof delayed]];
      const [N, m] = [a.n + b.n, a.k + b.k];
      variance += (a.n * b.n * m * (N - m)) / (N * N * (N - 1));
    }
    const deviation = r.zAsymptotic * Math.sqrt(variance);
    expect((Math.abs(deviation) - 0.5) ** 2 / variance).toBeCloseTo(3.9286, 4);
    expect(r.informativeItems).toBe(3);

    const dist = enumerate(delayed, immediate);
    const observed = 16;
    const pObs = dist.get(observed)!;
    let rTwoSided = 0;
    let below = 0;
    let above = 0;
    for (const [s, p] of dist) {
      if (p <= pObs * (1 + 1e-7)) rTwoSided += p;
      if (s < observed) below += p;
      if (s > observed) above += p;
    }
    expect(rTwoSided).toBeCloseTo(0.03994, 5);
    expect(r.pValue).toBeCloseTo(2 * Math.min(below, above) + pObs, 12);
    expect(r.z).toBeGreaterThan(0);
  });

  it('is McNemar with one trial per item per side', () => {
    const before: ItemCounts = {};
    const after: ItemCounts = {};
    const pairs = [...Array(10).fill([1, 0]), ...Array(3).fill([0, 1]), ...Array(20).fill([1, 1]), ...Array(5).fill([0, 0])];
    pairs.forEach(([b, a], i) => {
      before[i] = { n: 1, k: b };
      after[i] = { n: 1, k: a };
    });
    const r = cmhTest(before, after);
    expect(r.zAsymptotic).toBeCloseTo((3 - 10) / Math.sqrt(13), 12);
    expect(r.informativeItems).toBe(13);
    // Exact mid-p McNemar: after-passes among the 13 discordant pairs ~ Binomial(13, 1/2).
    let below = 0;
    for (let x = 0; x < 3; x++) below += choose(13, x) / 2 ** 13;
    expect(r.pValue).toBeCloseTo(2 * (below + choose(13, 3) / 2 ** 13 / 2), 12);
    expect(r.z).toBeLessThan(0);
  });

  it('matches the asymptotic z when events are plentiful and ignores uninformative items', () => {
    const before = { a: { n: 300, k: 150 }, b: { n: 300, k: 240 }, always: { n: 300, k: 300 } };
    const after = { a: { n: 30, k: 11 }, b: { n: 30, k: 21 }, always: { n: 30, k: 30 } };
    const r = cmhTest(before, after);
    expect(r.informativeItems).toBe(2);
    expect(r.z).toBeCloseTo(r.zAsymptotic, 1);
    expect(cmhTest({ x: { n: 5, k: 5 } }, { x: { n: 3, k: 3 } })).toEqual({ z: 0, pValue: 1, zAsymptotic: 0, informativeItems: 0 });
  });
});

describe('itemMovers', () => {
  it('ranks items by the strength of their own evidence, not raw change', () => {
    const before = { steady: { n: 90, k: 90 }, noisy: { n: 90, k: 45 }, flat: { n: 90, k: 60 } };
    const after = { steady: { n: 3, k: 1 }, noisy: { n: 3, k: 0 }, flat: { n: 3, k: 2 }, newItem: { n: 3, k: 0 } };
    const movers = itemMovers(before, after, 2);
    expect(movers.map((m) => m.itemId)).toEqual(['steady', 'noisy']);
    expect(movers[0]).toMatchObject({ before: { n: 90, k: 90 }, after: { n: 3, k: 1 } });
    expect(movers[0].delta).toBeCloseTo(-2 / 3, 12);
    expect(movers[0].z).toBeLessThan(movers[1].z);
  });
});
