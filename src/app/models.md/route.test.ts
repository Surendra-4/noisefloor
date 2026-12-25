import { beforeEach, describe, expect, it, vi } from 'vitest';
import { site } from '@/config/site';
import type { MetricPoint, ModelSummary, SiteSummary } from '@/db/read-models';

const data = vi.hoisted(() => ({ summary: null as unknown }));

vi.mock('../_lib/data', () => ({ loadSiteSummary: async () => data.summary }));

const { GET } = await import('./route');

const point = (day: string, value: number, ci: [number, number] | null = null, n = 120): MetricPoint => ({
  day,
  value,
  ciLow: ci?.[0] ?? null,
  ciHigh: ci?.[1] ?? null,
  n,
  baseline: null,
  z: null,
  state: 'calibrating',
  anomaly: false,
});

function model(id: string, name: string, latest: Partial<ModelSummary['latest']>, over: Partial<ModelSummary> = {}): ModelSummary {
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
    latest: { quality: null, refusal: null, ttft: null, tps: null, output_tokens: null, cost: null, error_rate: null, ...latest },
    qualityTrace: [],
    lastChange: null,
    servedModel: null,
    ...over,
  };
}

const summary = (models: ModelSummary[], lastRunDay: string | null = '2026-12-25'): SiteSummary => ({
  models,
  daysSinceAnyChange: null,
  lastRunDay,
  suite: { version: 'v1', items: 144, repsPerItem: 1 },
  totalSamples: 0,
  hasSimulated: models.some((m) => m.simulated),
});

beforeEach(() => {
  data.summary = summary([]);
});

describe('GET /models.md', () => {
  it('is Markdown that names the models page as its canonical', async () => {
    const res = await GET();
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('link')).toBe(`<${site.url}/models>; rel="canonical"`);
  });

  it('has one row per model with a scored reading, in the site’s formats, a dash where a metric is missing', async () => {
    data.summary = summary([
      model('google/gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite', {
        quality: point('2026-12-25', 0.9333, [0.874, 0.966]),
        ttft: point('2026-12-25', 1300),
        tps: point('2026-12-25', 324),
      }),
      model('google/gemma-4-31b-it', 'Gemma 4 31B', { quality: point('2026-12-25', 0.8, [0.72, 0.86], 100) }),
      model('cloudflare/llama-4-scout', 'Llama 4 Scout', {}, { provider: 'cloudflare', vendor: 'Meta' }),
      model('mock/sim', 'Simulated', { quality: point('2026-12-25', 0.9) }, { simulated: true }),
      model('google/dropped', 'Dropped', { quality: point('2026-12-20', 0.9) }, { active: false }),
    ]);
    const text = await (await GET()).text();
    const rows = text.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Model') && !l.startsWith('| ---'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toBe(
      `| Gemini 3.5 Flash-Lite | Google | Google Gemini | 93.3% | 87.4–96.6% | 120 | 25 Dec 2026 | 1.30 s | 324 tokens/s | Calibrating | ${site.url}/models/google/gemini-3.5-flash-lite | ${site.url}/api/v1/models/google/gemini-3.5-flash-lite |`,
    );
    expect(rows[1]).toContain('| 80.0% | 72.0–86.0% | 100 | 25 Dec 2026 | – | – | Calibrating |');
    expect(text).toContain('from the run on 25 Dec 2026');
  });

  it('dates a speed figure that is not from the pass rate’s day', async () => {
    data.summary = summary([
      model('google/a', 'A', { quality: point('2026-12-25', 0.9, [0.8, 0.95]), ttft: point('2026-12-24', 800) }),
    ]);
    const text = await (await GET()).text();
    expect(text).toContain('| 800 ms (24 Dec 2026) |');
  });

  it('says so when no model has a reading or no run has completed', async () => {
    data.summary = summary([], null);
    const text = await (await GET()).text();
    expect(text).toContain('No run has completed yet.');
    expect(text).toContain('No model has a scored reading yet.');
    expect(text).not.toContain('| Model |');
  });
});
