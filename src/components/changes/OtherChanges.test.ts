import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChangeSummary } from '@/db/read-models';
import { OtherChangesNote, otherChangesOnChart } from './OtherChanges';

const change = (id: string, kind: ChangeSummary['kind'], detectedDay: string, over: Partial<ChangeSummary> = {}) =>
  ({ id, kind, metric: 'quality', modelName: 'Quill Latest', direction: kind === 'alias' ? null : 'up', delta: null, onsetDay: detectedDay, detectedDay, ...over }) as ChangeSummary;

// A re-pointed alias on 8 Dec, and the sustained rise flagged on 25 Dec that moves the baseline on its chart.
const alias = change('alias', 'alias', '2026-12-08');
const shift = change('shift', 'shift', '2026-12-25', { onsetDay: '2026-12-07' });
const series = [{ day: '2026-11-08' }, { day: '2026-12-08' }, { day: '2026-12-28' }];

const note = (current: ChangeSummary, others: ChangeSummary[], lastDay = '2026-12-28') =>
  renderToStaticMarkup(createElement(OtherChangesNote, { change: current, others, lastDay }))
    .replace(/<[^>]+>/g, '')
    .trim();

describe('otherChangesOnChart', () => {
  it('finds the later shift that falls on a re-point’s chart, and the re-point on the shift’s', () => {
    expect(otherChangesOnChart([shift, alias], alias, series, [alias])).toEqual([shift]);
    expect(otherChangesOnChart([shift, alias], shift, series, [shift])).toEqual([alias]);
  });

  it('leaves out what the chart already marks, one-day anomalies, other metrics and days not plotted', () => {
    const anomaly = change('anomaly', 'anomaly', '2026-12-25', { partOfShift: 'shift' });
    const speed = change('speed', 'shift', '2026-12-20', { metric: 'ttft' });
    const after = change('after', 'shift', '2027-01-20');
    const before = change('before', 'shift', '2026-10-01');
    // An anomaly's page marks the shift it became part of.
    expect(otherChangesOnChart([after, anomaly, shift, speed, before], anomaly, series, [shift])).toEqual([]);
    expect(otherChangesOnChart([shift, alias], alias, [], [alias])).toEqual([]);
  });
});

describe('OtherChangesNote', () => {
  it('names and links a later shift, and says why the baseline moves', () => {
    expect(note(alias, [shift])).toBe(
      'The chart also marks a later change: Quill Latest: quality rose, flagged 25 Dec 2026. A sustained shift starts a new baseline, so the baseline line moves after 25 Dec 2026.',
    );
    expect(renderToStaticMarkup(createElement(OtherChangesNote, { change: alias, others: [shift], lastDay: '2026-12-28' }))).toContain('href="/changes/shift"');
  });

  it('says nothing about the baseline for a re-point, or a shift with no day plotted after it', () => {
    expect(note(shift, [alias])).toBe('The chart also marks an earlier change: Quill Latest: alias re-pointed, flagged 8 Dec 2026.');
    expect(note(alias, [shift], '2026-12-25')).not.toContain('baseline');
  });

  it('lists several, and is empty when there is none', () => {
    const second = change('second', 'shift', '2026-12-27', { direction: 'down' });
    expect(note(alias, [shift, second])).toContain(
      'other changes: Quill Latest: quality rose, flagged 25 Dec 2026; Quill Latest: quality dropped, flagged 27 Dec 2026.',
    );
    expect(note(alias, [shift, second])).toContain('moves after 25 Dec 2026 and 27 Dec 2026.');
    expect(note(alias, [])).toBe('');
  });
});
