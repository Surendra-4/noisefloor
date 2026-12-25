import { describe, expect, it } from 'vitest';
import type { LatestItemOutcomes } from '@/db/queries';
import type { ChangeSummary, ModelStatus, ModelSummary, SiteSummary } from '@/db/read-models';
import { presentMarks } from '../models/ModelsTable';
import { boardHeadline, sortForResults } from './Board';

const DAY = '2026-12-24';

function model(id: string, status: ModelStatus, detectedDay?: string): ModelSummary {
  return {
    id,
    name: id,
    vendor: 'V',
    provider: 'p',
    apiModel: id,
    pinned: false,
    simulated: false,
    active: true,
    status,
    daysSinceChange: 0,
    neverChanged: !detectedDay,
    firstDay: '2026-12-01',
    lastDay: DAY,
    latest: {} as ModelSummary['latest'],
    qualityTrace: [],
    lastChange: detectedDay ? ({ id: `${id}-change`, modelId: id, detectedDay } as ChangeSummary) : null,
    servedModel: null,
  };
}

const summary = (models: ModelSummary[], lastRunDay: string | null = DAY): SiteSummary => ({
  models,
  daysSinceAnyChange: null,
  lastRunDay,
  suite: { version: 'v1', items: 3, repsPerItem: 1 },
  totalSamples: 0,
  hasSimulated: false,
});

const record = (outcomes: LatestItemOutcomes['outcomes'], day: string | null = DAY): LatestItemOutcomes => ({ day, outcomes, running: false });

describe('boardHeadline', () => {
  it('counts the models with a change detected on the last run day', () => {
    const one = summary([model('a', 'changed', DAY), model('b', 'changed', '2026-12-20'), model('c', 'stable')]);
    expect(boardHeadline(one, DAY).sentence).toBe('1 model changed today');
    const two = summary([model('a', 'changed', DAY), model('b', 'changed', DAY)]);
    expect(boardHeadline(two, DAY).sentence).toBe('2 models changed today');
    expect(boardHeadline(summary([model('c', 'stable')]), DAY).sentence).toBe('No changes flagged today');
  });

  it('says "today" only of the current day, and asks before the first run', () => {
    expect(boardHeadline(summary([model('a', 'changed', DAY)]), '2026-12-25').sentence).toBe('1 model changed on 24 Dec 2026');
    expect(boardHeadline(summary([], null), DAY)).toMatchObject({ sentence: 'Has your AI model changed?', value: null });
  });
});

describe('sortForResults', () => {
  it('puts the most recent change first, then watching, then the rest by name, then no reading', () => {
    const models = [
      model('zeta', 'stable'),
      model('older-change', 'changed', '2026-12-20'),
      model('alpha', 'stable'),
      model('watcher', 'watching'),
      model('today-change', 'changed', DAY),
      model('unread', 'stable'),
    ];
    const outcomes = new Map(models.map((m) => [m.id, record(m.id === 'unread' ? null : [0, 0, 0])]));
    expect(sortForResults(models, outcomes).map((m) => m.id)).toEqual(['today-change', 'older-change', 'watcher', 'alpha', 'zeta', 'unread']);
  });
});

describe('presentMarks', () => {
  it('lists the key marks the rows show, in the key’s order; "Answer passed" always stays', () => {
    const models = [model('a', 'stable'), model('b', 'stable')];
    const clean = new Map([
      ['a', record([0, 0, 0])],
      ['b', record([0, 0, 0])],
    ]);
    expect(presentMarks(models, clean)).toEqual(['passed']);

    const mixed = new Map([
      ['a', record([0, 1, null])],
      ['b', record(null, null)],
    ]);
    expect(presentMarks(models, mixed)).toEqual(['passed', 'failed', 'error', 'pending']);

    const changed = [model('a', 'changed', DAY)];
    expect(presentMarks(changed, new Map([['a', record([0, 0.5, 0])]]))).toEqual(['passed', 'failed', 'change']);
  });
});
