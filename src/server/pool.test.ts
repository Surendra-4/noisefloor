import { describe, expect, it } from 'vitest';
import { mapLimit, pacer } from './pool';

describe('mapLimit', () => {
  it('keeps input order and never has more than `limit` calls in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([30, 10, 20, 0, 5], 2, async (ms) => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, ms));
      inFlight--;
      return ms * 2;
    });
    expect(out).toEqual([60, 20, 40, 0, 10]);
    expect(peak).toBe(2);
  });

  it('rejects with the first error', async () => {
    await expect(mapLimit([1, 2, 3], 3, async (x) => (x === 2 ? Promise.reject(new Error('two')) : x))).rejects.toThrow('two');
  });
});

describe('pacer', () => {
  it('spaces calls by the interval from the last slot, and lets a late call straight through', async () => {
    let now = 1_000;
    const sleeps: number[] = [];
    const pace = pacer(100, { now: () => now, sleep: async (ms) => void sleeps.push(ms) });
    // Three lanes ask at once: the first goes now, the others queue one interval apart.
    await Promise.all([pace(), pace(), pace()]);
    expect(sleeps).toEqual([100, 200]);
    // Long after the last slot (1,200) nothing waits; the call right behind it waits a full interval.
    now = 5_000;
    await pace();
    await pace();
    expect(sleeps).toEqual([100, 200, 100]);
  });
});
