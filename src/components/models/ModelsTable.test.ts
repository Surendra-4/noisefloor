import { describe, expect, it } from 'vitest';
import type { ModelSummary } from '@/db/read-models';
import { daysCell, daysNote, DEFAULT_SORT, matchesSearch, modelsHref, parseSort, searchWords, sortModels } from './ModelsTable';

const change = (detectedDay: string) => ({ detectedDay }) as ModelSummary['lastChange'];
/** First run 1 Dec, latest run `days` days later, so the days since the first one are `days`. */
const span = (days: number) => ({ firstDay: '2026-12-01', lastDay: `2026-12-${String(1 + days).padStart(2, '0')}` });
const neverChanged = (days: number) => ({ ...span(days), daysSinceChange: days, neverChanged: true, lastChange: null });
const changedAgo = (days: number, detectedDay = '2026-12-12') => ({ ...span(20), daysSinceChange: days, neverChanged: false, lastChange: change(detectedDay) });
const unread = { firstDay: null, lastDay: null, daysSinceChange: null, neverChanged: false, lastChange: null };

describe('daysCell', () => {
  it('leads with words for a model that never changed, never a bare 0', () => {
    expect(daysCell(neverChanged(0))).toEqual({ value: 'No change yet', note: 'tracked 1 day' });
    expect(daysCell(neverChanged(11))).toEqual({ value: 'No change yet', note: 'tracked 12 days' });
  });

  it('keeps the count for a model that changed, singular and plural', () => {
    expect(daysCell(changedAgo(12))).toEqual({ value: '12 days since change', note: 'changed 12 Dec' });
    expect(daysCell(changedAgo(1))).toEqual({ value: '1 day since change', note: 'changed 12 Dec' });
  });

  it('says there is no reading yet without data', () => {
    expect(daysCell(unread)).toEqual({ value: '–', note: 'no reading yet' });
  });

  it('gives the line under the state the same reading, and none on the day of a change', () => {
    expect(daysNote(neverChanged(0))).toBe('tracked 1 day');
    expect(daysNote(changedAgo(12))).toBe('12 days since change');
    expect(daysNote(changedAgo(1))).toBe('1 day since change');
    expect(daysNote(changedAgo(0, '2026-12-24'))).toBeNull();
    expect(daysNote(unread)).toBeNull();
  });
});

describe('sortModels by days since change', () => {
  const row = (name: string, daysSinceChange: number | null) => ({ name, daysSinceChange, latest: {} as ModelSummary['latest'] });
  const models = [row('New', 0), row('Changed', 12), row('No data', null), row('Steady', 5)];

  it('sorts on the number behind the words, with no-data models last either way', () => {
    expect(sortModels(models, parseSort('days', 'desc')).map((m) => m.name)).toEqual(['Changed', 'Steady', 'New', 'No data']);
    expect(sortModels(models, parseSort('days', 'asc')).map((m) => m.name)).toEqual(['New', 'Steady', 'Changed', 'No data']);
  });
});

const gemmaOnCloudflare = {
  name: 'Gemma 4 26B on Cloudflare',
  vendor: 'Google',
  provider: 'cloudflare',
  apiModel: '@cf/google/gemma-4-26b-a4b-it',
};

describe('matchesSearch', () => {
  it('matches name, vendor, provider id, provider name and API model id, ignoring case', () => {
    for (const q of ['gemma', 'GOOGLE', 'cloudflare', 'workers ai', 'a4b-it']) {
      expect(matchesSearch(gemmaOnCloudflare, searchWords(q))).toBe(true);
    }
  });

  it('needs every word, in any field', () => {
    expect(matchesSearch(gemmaOnCloudflare, searchWords('gemma cloudflare'))).toBe(true);
    expect(matchesSearch(gemmaOnCloudflare, searchWords('gemma openai'))).toBe(false);
  });

  it('treats a blank search as no words', () => {
    expect(searchWords('   ')).toEqual([]);
  });
});

describe('modelsHref', () => {
  it('leaves the default sort and an empty search out of the URL', () => {
    expect(modelsHref(DEFAULT_SORT)).toBe('/models');
    expect(modelsHref(DEFAULT_SORT, 'gemma 4')).toBe('/models?q=gemma+4');
    expect(modelsHref(parseSort('quality', undefined), 'gemma')).toBe('/models?q=gemma&sort=quality&dir=desc');
  });

  it('never carries an empty q=, so a sort link from a blank search stays clean', () => {
    expect(modelsHref(DEFAULT_SORT, '')).toBe('/models');
    expect(modelsHref(DEFAULT_SORT, '   ')).toBe('/models');
    expect(modelsHref(parseSort('quality', undefined), ' ')).toBe('/models?sort=quality&dir=desc');
  });
});
