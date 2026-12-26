import { describe, expect, it } from 'vitest';
import { detectStream, type DetectOptions, type Period } from './detector';

/*
 * A fixed history in, the exact flags out. The other tests check properties of the detector; this one
 * notices any change to its arithmetic, which would re-judge the history on the site. If it fails after a
 * deliberate change, run `pnpm audit:detector` before updating the numbers.
 *
 * The thresholds are written out rather than read from the config, so tuning the config does not move them.
 */
const OPTIONS: DetectOptions = { k: 0.5, h: 8, anomalyZ: 4.5, watchShare: 0.5, minBaseline: 7, maxBaseline: 90 };

/** Forty questions asked three times a day; each day's failures land on different questions, in rotation. */
function day(index: number, failures: number): Period {
  const counts = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`q${i}`, { n: 3, k: 3 }]));
  for (let f = 0; f < failures; f++) counts[`q${(index * 7 + f * 3) % 40}`].k -= 1;
  return { id: `d${index}`, obs: { kind: 'rate', counts } };
}

const round = (x: number) => Number(x.toPrecision(4));

describe('detectStream on a fixed history', () => {
  // 20 ordinary days with 4 to 7 failures of 120, one very bad day, 9 ordinary days, then twice to three times as many failures.
  const ordinary = [5, 6, 4, 5, 7, 5, 4, 6, 5, 6];
  const failures = [...ordinary, ...ordinary, 34, ...ordinary.slice(1), 14, 16, 13, 15, 17, 14, 15, 16, 14, 15];
  const { periods, events } = detectStream(failures.map((f, i) => day(i, f)), OPTIONS);

  it('raises exactly these flags', () => {
    expect(events.map(({ kind, direction, onsetId, detectedId, before, after, delta, low, high, z, nBefore, nAfter }) => ({
      kind, direction, onsetId, detectedId, before: round(before), after: round(after), delta: round(delta), low: round(low), high: round(high), z: round(z), nBefore, nAfter,
    }))).toMatchInlineSnapshot(`
      [
        {
          "after": 0.7167,
          "before": 0.9558,
          "delta": -0.2392,
          "detectedId": "d20",
          "direction": "down",
          "high": -0.1613,
          "kind": "anomaly",
          "low": -0.3321,
          "nAfter": 120,
          "nBefore": 2400,
          "onsetId": "d20",
          "z": -5.31,
        },
        {
          "after": 0.875,
          "before": 0.9557,
          "delta": -0.08075,
          "detectedId": "d34",
          "direction": "down",
          "high": -0.05451,
          "kind": "shift",
          "low": -0.1117,
          "nAfter": 600,
          "nBefore": 3480,
          "onsetId": "d30",
          "z": -5.311,
        },
      ]
    `);
  });

  // The first letter of each day's state: calibrating, stable, watching, alarm.
  it('gives each day exactly this state', () => {
    expect(periods.map((p) => p.state[0]).join('')).toBe('cccccccssssssssssssswwssssssssswwwaccsss');
    expect(periods.filter((p) => p.anomaly).map((p) => p.id)).toEqual(['d20']);
  });
});
