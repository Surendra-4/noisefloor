import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import type { ChangeSummary, MetricPoint, ModelSummary, SiteSummary } from '@/db/read-models';

const data = vi.hoisted(() => ({ summary: null as unknown, changes: [] as unknown[] }));

vi.mock('../_lib/data', () => ({
  loadSiteSummary: async () => data.summary,
  loadChanges: async () => data.changes,
}));

const { GET } = await import('./route');

const quality = (day: string): MetricPoint => ({ day, value: 0.9, ciLow: 0.85, ciHigh: 0.94, n: 120, baseline: null, z: null, state: 'calibrating', anomaly: false });

function model(id: string, name: string, over: Partial<ModelSummary> & { reading?: boolean } = {}): ModelSummary {
  const { reading = true, ...rest } = over;
  return {
    id,
    name,
    vendor: 'Google',
    provider: 'google',
    apiModel: id,
    pinned: false,
    simulated: false,
    active: true,
    status: 'calibrating',
    daysSinceChange: 1,
    neverChanged: true,
    firstDay: '2026-12-24',
    lastDay: '2026-12-25',
    latest: { quality: reading ? quality('2026-12-25') : null } as ModelSummary['latest'],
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

const text = async () => (await GET()).text();

beforeEach(() => {
  data.summary = summary([]);
  data.changes = [];
});

describe('GET /llms.txt', () => {
  it('states the coverage, the flags and the calibration rule after the method paragraph', async () => {
    data.summary = summary([model('google/a', 'Model A'), model('cloudflare/b', 'Model B', { reading: false, firstDay: '2026-12-23', lastDay: '2026-12-25' })]);
    data.changes = [{ id: 'x', simulated: false } as ChangeSummary, { id: 'demo', simulated: true } as ChangeSummary];
    const body = await text();
    expect(body).toContain(
      `As of 25 Dec 2026: 2 model APIs tracked, 1 change flagged. Tracking began on 23 Dec 2026; each model's page gives its own first day. The detector needs ${detectConfig.minBaselineRate} valid days for a model before it can flag a change.`,
    );
    expect(body.indexOf('As of ')).toBeGreaterThan(body.indexOf('private monitors that use their own provider API key.'));
  });

  it('lists only the model pages that may be indexed, each with its JSON', async () => {
    data.summary = summary([
      model('google/a', 'Model A'),
      model('cloudflare/b', 'Model B', { reading: false }),
      model('mock/c', 'Model C', { simulated: true }),
      model('google/d', 'Model D', { active: false }),
    ]);
    const body = await text();
    const section = body.slice(body.indexOf('## Models'), body.indexOf('## Private monitors'));
    expect(section.trim().split('\n').slice(2)).toEqual([`- [Model A](${site.url}/models/google/a): Google; JSON at ${site.url}/api/v1/models/google/a`]);
  });

  it('leaves out the Models section, the status line and the simulated note when they have nothing to say', async () => {
    const body = await text();
    expect(body).not.toContain('## Models');
    expect(body).not.toContain('As of ');
    expect(body).not.toContain('simulated');
    expect(body).toContain('No real model has been measured yet.');
  });

  it('mentions simulated models only when the data has them', async () => {
    data.summary = summary([model('mock/c', 'Model C', { simulated: true })]);
    expect(await text()).toContain('Models marked "simulated" in the data are demonstration data');
  });

  it('links the Markdown table, the new pages and the free-tier limit', async () => {
    const body = await text();
    for (const path of [
      '/models.md',
      '/about',
      '/privacy',
      '/terms',
      '/private-monitors',
      '/glossary',
      '/guides/detect-silent-model-updates',
      '/guides/model-aliases-and-pinned-versions',
      '/guides/llm-eval-sample-size',
    ]) {
      expect(body).toContain(`](${site.url}${path})`);
    }
    expect(body).toContain('- Most of the tracked list is model APIs that can carry the daily run free of charge. 7 models (Claude Fable 5.2, ');
    expect(body).toContain('Claude Haiku 4.5) are paid for from a fixed budget and may leave the list when it runs out.');
  });
});
