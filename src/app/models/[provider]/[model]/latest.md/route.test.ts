import { beforeEach, describe, expect, it, vi } from 'vitest';
import { METRIC_KEYS, type MetricKey } from '@/config/metrics';
import { site } from '@/config/site';
import type { MetricPoint, ModelDetail, ModelSummary } from '@/db/read-models';

const data = vi.hoisted(() => ({ detail: null as unknown }));

vi.mock('../../../../_lib/data', () => ({ loadModelDetail: async () => data.detail }));

const { GET } = await import('./route');

const point = (day: string, value: number, extra: Partial<MetricPoint> = {}): MetricPoint => ({
  day,
  value,
  ciLow: null,
  ciHigh: null,
  n: 120,
  baseline: null,
  z: null,
  state: 'calibrating',
  anomaly: false,
  ...extra,
});

/** A model with two days of quality; time to first token on the first day only, output speed on the last. */
function detail(over: Partial<ModelSummary> = {}): ModelDetail {
  const quality = [point('2026-12-24', 0.9, { ciLow: 0.83, ciHigh: 0.94 }), point('2026-12-25', 0.9333, { ciLow: 0.874, ciHigh: 0.966 })];
  const ttft = [point('2026-12-24', 800)];
  const tps = [point('2026-12-25', 324)];
  const none = Object.fromEntries(METRIC_KEYS.map((k) => [k, null])) as Record<MetricKey, MetricPoint | null>;
  const summary = {
    id: 'cloudflare/llama-4-scout',
    name: 'Llama 4 Scout',
    vendor: 'Meta',
    provider: 'cloudflare',
    apiModel: '@cf/meta/llama-4-scout',
    pinned: false,
    simulated: false,
    active: true,
    status: 'calibrating',
    firstDay: '2026-12-24',
    lastDay: '2026-12-25',
    latest: { ...none, quality: quality[1], ttft: ttft[0], tps: tps[0] },
    ...over,
  };
  return { summary, series: { quality, ttft, tps }, suiteVersion: 'abc123' } as unknown as ModelDetail;
}

const get = () => GET(new Request('http://localhost/'), { params: Promise.resolve({ provider: 'cloudflare', model: 'llama-4-scout' }) });

beforeEach(() => {
  data.detail = detail();
});

describe('GET /models/{provider}/{model}/latest.md', () => {
  it('is Markdown that names the model page as its canonical', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('link')).toBe(`<${site.url}/models/cloudflare/llama-4-scout>; rel="canonical"`);
  });

  it('gives the latest reading, a dash for a speed from another day, then the days newest first', async () => {
    const page = `${site.url}/models/cloudflare/llama-4-scout`;
    const tables = (await (await get()).text()).split('\n').filter((l) => l.startsWith('|'));
    expect(tables).toEqual([
      '| Model | Maker | Served by | Pass rate | 95% interval | Scored answers | Day | Time to first token | Output speed | Status | Page | JSON |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      `| Llama 4 Scout | Meta | Cloudflare Workers AI | 93.3% | 87.4–96.6% | 120 | 25 Dec 2026 | – | 324 tokens/s | Calibrating | [page](${page}) | [JSON](${site.url}/api/v1/models/cloudflare/llama-4-scout) |`,
      '| Day | Pass rate | 95% interval | Scored answers | Time to first token | Output speed |',
      '| --- | --- | --- | --- | --- | --- |',
      '| 25 Dec 2026 | 93.3% | 87.4–96.6% | 120 | – | 324 tokens/s |',
      '| 24 Dec 2026 | 90.0% | 83.0–94.0% | 120 | 800 ms | – |',
    ]);
  });

  it('answers 404 for an unknown model, one with no reading, and a simulated one', async () => {
    const unread = detail();
    unread.summary.latest.quality = null;
    for (const d of [null, unread, detail({ simulated: true })]) {
      data.detail = d;
      expect((await get()).status).toBe(404);
    }
  });
});
