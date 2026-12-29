import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RunPoint } from '@/server/monitors/queries';
import { RunChart } from './RunChart';

const run = (i: number, baseline: number | null): RunPoint => ({
  id: `r${i}`,
  trigger: 'schedule',
  status: 'complete',
  error: null,
  startedAt: Date.UTC(2026, 11, 28) + i * 3_600_000,
  finishedAt: null,
  passRate: 0.9,
  ciLow: 0.6,
  ciHigh: 0.98,
  n: 10,
  baseline,
  z: null,
  state: baseline === null ? 'calibrating' : 'stable',
  anomaly: false,
});

const draw = (runs: RunPoint[]) => renderToStaticMarkup(createElement(RunChart, { runs, events: [] }));
const calibrating = Array.from({ length: 7 }, (_, i) => run(i, null));
/** Level `<line>`s other than the gridlines, which span the whole plot (x from 0 to 1000). */
const shortLevelLines = (svg: string) =>
  [...svg.matchAll(/<line [^>]*x1="([\d.]+)" x2="([\d.]+)" y1="([\d.]+)" y2="([\d.]+)"/g)].filter(
    ([, x1, x2, y1, y2]) => y1 === y2 && !(x1 === '0' && x2 === '1000'),
  );

describe('RunChart’s baseline', () => {
  it('is drawn across the first compared run, so the key never names a line that is not there', () => {
    const html = draw([...calibrating, run(7, 0.986)]);
    expect(html).toContain('Baseline (normal level)');
    const lines = shortLevelLines(html);
    expect(lines).toHaveLength(1);
    // One step of eight: an eighth of the plot, at the right-hand end.
    expect([Number(lines[0][1]), Number(lines[0][2])]).toEqual([875, 1000]);
  });

  it('is one path, with no extra segment, once two runs have one', () => {
    const html = draw([...calibrating, run(7, 0.986), run(8, 0.975)]);
    expect(html).toContain('Baseline (normal level)');
    expect(shortLevelLines(html)).toHaveLength(0);
  });

  it('is neither drawn nor named while calibrating', () => {
    const html = draw(calibrating);
    expect(html).not.toContain('Baseline (normal level)');
    expect(shortLevelLines(html)).toHaveLength(0);
  });
});

describe('RunChart’s axis labels', () => {
  it('reads as a run’s day and time, with the time in a part of its own so a narrow plot can set it below', () => {
    const html = draw(calibrating);
    // The first and last of the seven hourly runs, as text.
    const text = html.replace(/<[^>]*>/g, '');
    expect(text).toContain('28 Dec, 00:00');
    expect(text).toContain('28 Dec, 06:00');
    expect(html).toMatch(/<span[^>]*>06:00<\/span>/);
  });

  it('marks the labels that sit a single run from a neighbour, which a narrow plot leaves out', () => {
    // The hours of the labels carrying the mark: each run is an hour after the one before.
    const marked = (n: number) =>
      [...draw(Array.from({ length: n }, (_, i) => run(i, null))).matchAll(/data-close="true">.*?<span[^>]*>(\d\d):00<\/span>/g)].map(([, hour]) => Number(hour));
    expect(marked(6)).toEqual([]);
    expect(marked(7)).toEqual([3, 5]);
    expect(marked(8)).toEqual([5]);
    expect(marked(20)).toEqual([]);
  });
});
