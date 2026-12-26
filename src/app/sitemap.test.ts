import { beforeEach, describe, expect, it, vi } from 'vitest';
import { site } from '@/config/site';
import { PAGE_DATES } from '@/content/dates';
import type { ChangeSummary, MetricPoint, ModelSummary, SiteSummary } from '@/db/read-models';

const data = vi.hoisted(() => ({ summary: null as unknown, changes: [] as unknown[] }));

vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock('./_lib/data', () => ({
  METRICS_TAG: 'metrics',
  loadSiteSummary: async () => data.summary,
  loadChanges: async () => data.changes,
}));

const { default: sitemap } = await import('./sitemap');

const point = (day: string): MetricPoint => ({ day, value: 0.9, ciLow: 0.85, ciHigh: 0.94, n: 120, baseline: null, z: null, state: 'calibrating', anomaly: false });

function model(id: string, over: Partial<ModelSummary> & { quality?: MetricPoint | null } = {}): ModelSummary {
  const { quality = point('2026-12-25'), ...rest } = over;
  return {
    id,
    name: id,
    vendor: 'V',
    provider: 'p',
    apiModel: id,
    pinned: false,
    simulated: false,
    active: true,
    status: 'calibrating',
    daysSinceChange: 1,
    neverChanged: true,
    firstDay: '2026-12-24',
    lastDay: '2026-12-25',
    latest: { quality } as ModelSummary['latest'],
    qualityTrace: [],
    lastChange: null,
    servedModel: null,
    ...rest,
  };
}

const summary = (models: ModelSummary[]): SiteSummary => ({
  models,
  daysSinceAnyChange: null,
  lastRunDay: '2026-12-25',
  suite: { version: 'v1', items: 144, repsPerItem: 1 },
  totalSamples: 0,
  hasSimulated: models.some((m) => m.simulated),
});

const paths = (entries: Awaited<ReturnType<typeof sitemap>>) => entries.map((e) => e.url.slice(site.url.length));

beforeEach(() => {
  data.summary = summary([]);
  data.changes = [];
});

describe('sitemap', () => {
  it('lists only model pages that may be indexed: tracked, real and with a scored reading', async () => {
    data.summary = summary([
      model('google/read'),
      model('cloudflare/no-reading', { quality: null }),
      model('google/dropped', { active: false }),
      model('mock/simulated', { simulated: true }),
    ]);
    const models = paths(await sitemap()).filter((p) => p.startsWith('/models/'));
    expect(models).toEqual(['/models/google/read']);
  });

  it('gives the empty change log no date, and the newest flag’s day once there is one', async () => {
    const empty = (await sitemap()).find((e) => e.url === `${site.url}/changes`);
    expect(empty?.lastModified).toBeUndefined();

    data.changes = [{ id: 'c1', detectedDay: '2026-12-26', simulated: false } as ChangeSummary];
    const entries = await sitemap();
    expect(entries.find((e) => e.url === `${site.url}/changes`)?.lastModified).toEqual(new Date('2026-12-26T00:00:00Z'));
    expect(paths(entries)).toContain('/changes/c1');
  });

  it('dates the guides index by its newest guide and lists the new reading pages', async () => {
    const entries = await sitemap();
    const newest = [PAGE_DATES.guideChatgpt, PAGE_DATES.guideDetect, PAGE_DATES.guideAliases, PAGE_DATES.guideSampleSize]
      .map((d) => d.updated)
      .sort()
      .at(-1);
    expect(entries.find((e) => e.url === `${site.url}/guides`)?.lastModified).toEqual(new Date(`${newest}T00:00:00Z`));
    expect(paths(entries)).toEqual(
      expect.arrayContaining([
        '/about',
        '/privacy',
        '/terms',
        '/private-monitors',
        '/glossary',
        '/guides/detect-silent-model-updates',
        '/guides/model-aliases-and-pinned-versions',
        '/guides/llm-eval-sample-size',
      ]),
    );
  });

  it('lists each URL once and never a sign-in page', async () => {
    data.summary = summary([model('google/read')]);
    const all = paths(await sitemap());
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((p) => /^\/(login|signup|monitors|account)/.test(p))).toEqual([]);
  });
});
