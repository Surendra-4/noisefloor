import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MetricPoint } from '@/db/read-models';
import { MethodSection, type MethodExample } from './MethodSection';

const point = (day: string, value: number): MetricPoint => ({ day, value, ciLow: value, ciHigh: value + 0.1, n: 24, baseline: 0.02, z: null, state: 'stable', anomaly: false });

/** A refusal rate that went up: the caption must not call it a drop. */
const rise: MethodExample = {
  modelName: 'Wren Mini',
  simulated: true,
  metric: 'refusal',
  points: [point('2026-12-20', 0.02), point('2026-12-21', 0.12), point('2026-12-28', 0.125)],
  changes: [{ id: 'c1', kind: 'shift', onsetDay: '2026-12-21', detectedDay: '2026-12-28' }],
};

describe('MethodSection', () => {
  it('describes the flagged span in words that hold for a rise as for a drop', () => {
    const html = renderToStaticMarkup(
      createElement(MethodSection, { suite: { version: 'v1', items: 144, repsPerItem: 1 }, falseAlarmsPerYear: 1, example: rise }),
    );
    expect(html).toContain('The red span runs from when the change began to the day the detector was sure enough to flag it.');
    expect(html).not.toContain('drop began');
  });
});
