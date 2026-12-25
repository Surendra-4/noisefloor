import { describe, expect, it } from 'vitest';
import { cusumArl0, thresholdsForBudget } from './cusum';
import { detectStream, type DetectOptions, type Period } from './detector';
import type { ItemCounts } from './rates';
import { createRng, logitShiftFor, rateStream, scalarStream, suites } from './simulate';

const publicOptions: DetectOptions = {
  k: 0.5,
  ...thresholdsForBudget({ streams: 50, periodsPerYear: 365, falseAlarmsPerYear: 1, k: 0.5 }),
  watchShare: 0.5,
  minBaseline: 7,
  maxBaseline: 90,
};
const publicProfile = { probs: suites.public, trials: 3, daySd: 0 };
const index = (id: string) => Number(id.slice(1));

/** Every item fails: the worst possible day. */
const catastrophe = (id: string): Period => {
  const counts: ItemCounts = {};
  suites.public.forEach((_, i) => (counts[`i${i}`] = { n: 3, k: 0 }));
  return { id, obs: { kind: 'rate', counts } };
};

describe('detectStream: bookkeeping', () => {
  it('calibrates first, then compares each period with its baseline', () => {
    const periods = rateStream(createRng(1), publicProfile, 12);
    const { periods: out } = detectStream(periods, publicOptions);
    expect(out.slice(0, 7).every((p) => p.state === 'calibrating' && p.z === null && p.baseline === null)).toBe(true);
    expect(out[7].state).toBe('stable');
    expect(out[7].z).not.toBeNull();
    expect(out[7].baseline).toBeGreaterThan(0.7);
    expect(out[7].value).toBeGreaterThan(out[7].low!);
    expect(out[7].n).toBe(360);
  });

  it('marks missing periods insufficient and lets them change nothing', () => {
    const periods = rateStream(createRng(2), publicProfile, 60);
    const withGaps: Period[] = periods.flatMap((p, i) => (i % 9 === 4 ? [{ id: `gap${i}`, obs: { kind: 'missing' } }, p] : [p]));
    const plain = detectStream(periods, publicOptions);
    const gapped = detectStream(withGaps, publicOptions);
    const gaps = gapped.periods.filter((p) => p.id.startsWith('gap'));
    expect(gaps.every((p) => p.state === 'insufficient' && p.value === null && p.n === 0)).toBe(true);
    expect(gapped.periods.filter((p) => !p.id.startsWith('gap'))).toEqual(plain.periods);
  });

  it('is causal: detecting on a prefix gives the prefix of detecting on the whole', () => {
    const rng = createRng(3);
    const periods = rateStream(rng, publicProfile, 200, { start: 90, end: 200, logitShift: logitShiftFor(suites.public, -0.06) });
    periods[50] = { id: periods[50].id, obs: { kind: 'missing' } };
    periods[120] = catastrophe(periods[120].id);
    const whole = detectStream(periods, publicOptions);
    expect(whole.events.some((e) => e.kind === 'shift')).toBe(true);
    for (const length of [8, 51, 91, 95, 100, 121, 150, 199]) {
      const prefix = detectStream(periods.slice(0, length), publicOptions);
      expect(prefix.periods).toEqual(whole.periods.slice(0, length));
      expect(prefix.events).toEqual(whole.events.filter((e) => index(e.detectedId) < length));
    }
  });

  it('is deterministic and rejects a stream that mixes kinds', () => {
    const periods = rateStream(createRng(4), publicProfile, 40);
    expect(detectStream(periods, publicOptions)).toEqual(detectStream(periods, publicOptions));
    const mixed: Period[] = [...periods.slice(0, 3), { id: 'x', obs: { kind: 'scalar', value: 1, n: 10 } }];
    expect(() => detectStream(mixed, publicOptions)).toThrow(TypeError);
    expect(() => detectStream(periods, { ...publicOptions, minBaseline: 1 })).toThrow(RangeError);
  });
});

describe('detectStream: events', () => {
  it('flags one catastrophic day as an anomaly but never as a sustained shift; two in a row alarm', () => {
    const periods = rateStream(createRng(5), publicProfile, 100);
    expect(detectStream(periods, publicOptions).periods[99].cusumLo).toBe(0);

    const one = detectStream([...periods, catastrophe('bad1'), ...rateStream(createRng(6), publicProfile, 5).map((p, i) => ({ ...p, id: `after${i}` }))], publicOptions);
    expect(one.events.map((e) => [e.kind, e.direction])).toEqual([['anomaly', 'down']]);
    expect(one.events[0]).toMatchObject({ onsetId: 'bad1', detectedId: 'bad1', after: 0 });
    expect(one.events[0].pValue).toBeLessThan(1e-10);
    expect(one.periods.find((p) => p.id === 'bad1')!.state).toBe('watching');

    const two = detectStream([...periods, catastrophe('bad1'), catastrophe('bad2')], publicOptions);
    expect(two.events.filter((e) => e.kind === 'anomaly').map((e) => e.detectedId)).toEqual(['bad1']);
    const shift = two.events.find((e) => e.kind === 'shift')!;
    expect(shift).toMatchObject({ direction: 'down', onsetId: 'bad1', detectedId: 'bad2', after: 0 });
    expect(two.periods.at(-1)!.state).toBe('alarm');
  });

  it('detects a sustained 10-point drop within days, dates it, and starts a new regime', () => {
    const shift = logitShiftFor(suites.public, -0.1);
    const periods = rateStream(createRng(7), publicProfile, 140, { start: 120, end: 140, logitShift: shift });
    const { periods: out, events } = detectStream(periods, publicOptions);
    const alarm = events.find((e) => e.kind === 'shift')!;
    expect(alarm.direction).toBe('down');
    expect(index(alarm.onsetId)).toBe(120);
    expect(index(alarm.detectedId)).toBeLessThanOrEqual(125);
    expect(alarm.low).toBeLessThan(-0.1 + 0.03);
    expect(alarm.high).toBeGreaterThan(-0.1 - 0.03);
    expect(alarm.high).toBeLessThan(0);
    expect(alarm.delta).toBeCloseTo(alarm.after - alarm.before, 12);
    expect(alarm.pValue).toBeLessThan(1e-6);
    expect(alarm.nBefore).toBeGreaterThan(80 * 360);
    expect(alarm.movers).toHaveLength(5);
    expect(alarm.movers!.every((m) => m.z < 0)).toBe(true);
    expect(events.filter((e) => e.kind === 'shift' && index(e.detectedId) < 120)).toEqual([]);
    // Sharp days that continue a move already being watched are reported by the shift, not as anomalies.
    expect(events.filter((e) => e.kind === 'anomaly').length).toBeLessThanOrEqual(1);
    expect(out[index(alarm.detectedId) + 1].state).toBe('calibrating');
  });

  it('handles scalar streams: a step is a shift, a lone spike only an anomaly', () => {
    const options = { ...publicOptions, minBaseline: 10 };
    const step = scalarStream(createRng(8), 'normal', 150, { start: 100, end: 150, logitShift: 6 });
    const stepEvents = detectStream(step, options).events.filter((e) => e.kind === 'shift');
    expect(stepEvents).toHaveLength(1);
    expect(stepEvents[0]).toMatchObject({ direction: 'up', onsetId: 'p00100' });
    expect(stepEvents[0].delta).toBeGreaterThan(4);
    expect(stepEvents[0].movers).toBeUndefined();

    const spike = scalarStream(createRng(9), 'normal', 130, { start: 100, end: 101, logitShift: 60 });
    expect(detectStream(spike, options).events.map((e) => e.kind)).toEqual(['anomaly']);
  });
});

describe('detectStream: false alarms under no change', () => {
  it('stays inside a private monitor budget (ARL₀ 100 runs)', () => {
    const options = { ...publicOptions, ...thresholdsForBudget({ streams: 1, periodsPerYear: 1000, falseAlarmsPerYear: 10, k: 0.5 }) };
    const rng = createRng(10);
    let monitored = 0;
    let shifts = 0;
    let anomalies = 0;
    for (let s = 0; s < 200; s++) {
      const result = detectStream(rateStream(rng, { probs: suites.monitor, trials: 3, daySd: 0 }, 400), options);
      monitored += result.periods.filter((p) => p.z !== null).length;
      shifts += result.events.filter((e) => e.kind === 'shift').length;
      anomalies += result.events.filter((e) => e.kind === 'anomaly').length;
    }
    expect(shifts).toBeGreaterThan(0);
    expect(shifts).toBeLessThan(monitored / 100);
    expect(anomalies).toBeLessThan(monitored / 100);
  }, 60_000);

  it('is at least as conservative as CUSUM theory on the public suite, with and without day effects', () => {
    for (const daySd of [0, 0.3]) {
      const rng = createRng(11);
      const options = { ...publicOptions, h: 3 };
      let monitored = 0;
      let shifts = 0;
      for (let s = 0; s < 6; s++) {
        const result = detectStream(rateStream(rng, { ...publicProfile, daySd }, 1000), options);
        monitored += result.periods.filter((p) => p.z !== null).length;
        shifts += result.events.filter((e) => e.kind === 'shift').length;
      }
      expect(monitored / shifts).toBeGreaterThan(cusumArl0(3, 0.5));
    }
  }, 60_000);
});
