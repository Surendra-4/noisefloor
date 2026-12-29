import { describe, expect, it } from 'vitest';
import { monitorDetectConfig } from '@/config/monitoring';
import type { MonitorEvent, RunPoint } from '@/server/monitors/queries';
import { baselineFigure, counterCaption, headline, monitorStatus } from './monitor-state';

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 28);
const NOW = T0 + 100 * HOUR;
const total = monitorDetectConfig.minBaseline;

/** A finished run at hour `h`; a calibrating one has no baseline. */
const run = (h: number, state: RunPoint['state'] = 'stable'): RunPoint => ({
  id: `r${h}`,
  trigger: 'schedule',
  status: 'complete',
  error: null,
  startedAt: T0 + h * HOUR,
  finishedAt: T0 + h * HOUR,
  passRate: 0.5,
  ciLow: 0.3,
  ciHigh: 0.7,
  n: 10,
  baseline: state === 'calibrating' ? null : 0.975,
  z: null,
  state,
  anomaly: false,
});
const shift = (h: number): MonitorEvent => ({
  id: `e${h}`,
  runId: `r${h}`,
  kind: 'shift',
  direction: 'down',
  before: 0.975,
  after: 0.5,
  delta: -0.475,
  ciLow: -0.6,
  ciHigh: -0.3,
  pValue: 0.0001,
  detail: null,
  createdAt: T0 + h * HOUR,
  failedDeliveries: [],
});

const page = (runs: RunPoint[], events: MonitorEvent[], baselineResetAt: number | null, baselineRunCount: number) => {
  const learning = { runs, events, baselineResetAt, baselineRunCount };
  const status = monitorStatus(runs, events, NOW, baselineResetAt);
  return { status, headline: headline(status, learning), figure: baselineFigure(learning) };
};

describe('a flagged change', () => {
  it('is the state while the new baseline is learned, with the runs counted towards it', () => {
    const runs = [run(1), run(2, 'alarm'), run(3, 'calibrating')];
    expect(page(runs, [shift(2)], null, 3)).toEqual({
      status: 'changed',
      headline: 'Pass rate fell from 98% to 50%, flagged 1 run ago.',
      figure: { level: null, note: `3 of ${total} runs counted since the change` },
    });
  });
});

describe('after a baseline reset', () => {
  const runs = [run(1), run(2, 'alarm'), run(3, 'calibrating')];
  const resetAt = T0 + 3.5 * HOUR;

  it('is learning again, not changed, before any run has finished since', () => {
    expect(page(runs, [shift(2)], resetAt, 0)).toEqual({
      status: 'calibrating',
      headline: `Learning the baseline again since the reset: 0 of ${total} runs counted.`,
      figure: { level: null, note: `0 of ${total} runs counted since the reset on 28 Dec 2026` },
    });
  });

  it('counts the runs since the reset, and does not show the level from before it', () => {
    expect(page([run(1), run(2)], [], T0 + 1.5 * HOUR, 1).figure.level).toBe(0.975);
    expect(page([...runs, run(4, 'calibrating')], [shift(2)], resetAt, 1)).toMatchObject({
      status: 'calibrating',
      headline: `Learning the baseline again since the reset: 1 of ${total} runs counted.`,
    });
  });

  it('flags a change found after the reset as before', () => {
    expect(page([...runs, run(4, 'alarm')], [shift(4), shift(2)], resetAt, 2)).toMatchObject({
      status: 'changed',
      figure: { level: 0.975, note: 'From runs since the reset on 28 Dec 2026' },
    });
  });
});

describe('a monitor’s first runs', () => {
  it('counts them towards the baseline, up to the run that is first compared', () => {
    expect(page([run(1, 'calibrating')], [], null, 1)).toMatchObject({
      status: 'calibrating',
      headline: `Still learning what normal looks like: 1 of ${total} runs done.`,
      figure: { level: null, note: `1 of ${total} runs counted` },
    });
    expect(page([run(1, 'calibrating')], [], null, total)).toMatchObject({
      headline: 'The baseline is learned: the next run is the first compared with it.',
      figure: { note: `${total} runs counted: the next run is compared with them` },
    });
  });
});

describe('counterCaption', () => {
  it('agrees with the number printed beside it', () => {
    expect(counterCaption(1, true)).toBe('run since last change');
    expect(counterCaption(0, true)).toBe('runs since last change');
    expect(counterCaption(1, false)).toBe('run, no change');
    expect(counterCaption(8, false)).toBe('runs, no change');
  });
});
