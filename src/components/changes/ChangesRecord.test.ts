import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChangeSummary, ModelSummary } from '@/db/read-models';
import { ChangesRecord, type ChangesFilter } from './ChangesRecord';

const shift = {
  id: 'c1',
  modelId: 'mock/wren',
  modelName: 'Wren Mini',
  vendor: 'V',
  simulated: true,
  metric: 'quality',
  kind: 'shift',
  direction: 'down',
  onsetDay: '2026-12-20',
  detectedDay: '2026-12-22',
  before: 0.9,
  after: 0.8,
  delta: -0.1,
  ciLow: -0.14,
  ciHigh: -0.06,
  partOfShift: null,
} as ChangeSummary;

const models = ['wren', 'halcyon'].map((slug) => ({ id: `mock/${slug}`, name: slug, simulated: true, active: true, firstDay: '2026-12-01', status: 'stable' }) as ModelSummary);

/** The words on the page, markup removed. */
const page = (filter: Partial<ChangesFilter>, changes: ChangeSummary[] = [shift]) =>
  renderToStaticMarkup(
    createElement(ChangesRecord, { changes, models, filter: { kind: null, modelId: null, ...filter }, falseAlarmsPerYear: 1 }),
  ).replace(/<[^>]+>/g, ' ');

describe('the empty change log describes the filter in force', () => {
  it('a model alone: no kind was chosen, so none is mentioned', () => {
    const text = page({ modelId: 'mock/halcyon' });
    expect(text).toContain('No changes match this filter');
    expect(text).toContain('Nothing has been flagged for this model.');
    expect(text).not.toContain('of this kind');
  });

  it('a kind alone', () => {
    const text = page({ kind: 'alias' });
    expect(text).toContain('No changes match this filter');
    expect(text).toContain('Nothing of this kind has been flagged.');
  });

  it('a kind and a model', () => {
    const text = page({ kind: 'alias', modelId: 'mock/wren' });
    expect(text).toContain('No changes match these filters');
    expect(text).toContain('Nothing of this kind has been flagged for this model.');
  });

  it('nothing recorded at all: it says so, whatever the address asks for', () => {
    expect(page({}, [])).toContain('No changes yet');
    expect(page({ kind: 'alias', modelId: 'mock/wren' }, [])).toContain('No changes yet');
    expect(page({})).not.toContain('No changes match');
  });
});
