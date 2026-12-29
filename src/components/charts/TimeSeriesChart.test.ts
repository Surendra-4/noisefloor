import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MetricKey } from '@/config/metrics';
import type { MetricPoint } from '@/db/read-models';
import { TimeSeriesChart } from './TimeSeriesChart';

const point = (state: MetricPoint['state']): MetricPoint => ({
  day: '2026-12-29',
  value: 0.5,
  ciLow: null,
  ciHigh: null,
  n: 144,
  baseline: null,
  z: null,
  state,
  anomaly: false,
});
const draw = (metric: MetricKey, state: MetricPoint['state']) =>
  renderToStaticMarkup(createElement(TimeSeriesChart, { metric, points: [point(state)], title: 'A figure' }));
const words = (html: string) => html.replace(/<[^>]*>/g, ' ');
const REFERENCE = 'This figure is for reference and is not checked for change.';

describe('a metric the detector judges', () => {
  it('gives each day its state', () => {
    const html = draw('quality', 'calibrating');
    expect(words(html)).toContain('State');
    expect(words(html)).toContain('Calibrating');
    expect(words(html)).not.toContain(REFERENCE);
  });
});

describe('a metric the detector does not judge', () => {
  it.each(['cost', 'error_rate'] as const)('%s has no state anywhere, and says it is not checked', (metric) => {
    for (const state of ['stable', 'insufficient'] as const) {
      const text = words(draw(metric, state));
      expect(text).toContain(REFERENCE);
      expect(text).not.toMatch(/\b(State|Normal|Baseline|Calibrating)\b|Too few/);
    }
  });
});
