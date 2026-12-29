import { describe, expect, it } from 'vitest';
import { TRACKED_MODELS } from '@/config/models';
import { METRIC_KEYS, type MetricKey } from '@/config/metrics';
import type { ChangeSummary, MetricPoint, ModelDetail, ModelStatus, ModelSummary } from '@/db/read-models';
import {
  baseModelName,
  changePageDescription,
  changePageTitle,
  DESCRIPTION_MAX,
  indexedModels,
  isPublishable,
  modelDescription,
  modelPageTitle,
  readingSentence,
  relatedModels,
  testedModels,
} from './reading';

const point = (day: string, value: number, extra: Partial<MetricPoint> = {}): MetricPoint => ({
  day,
  value,
  ciLow: null,
  ciHigh: null,
  n: 0,
  baseline: null,
  z: null,
  state: 'calibrating',
  anomaly: false,
  ...extra,
});

const noLatest = Object.fromEntries(METRIC_KEYS.map((k) => [k, null])) as Record<MetricKey, MetricPoint | null>;

/** A model detail with only what the reading builders read. `validDays` quality days are in the series. */
function model(summary: Omit<Partial<ModelSummary>, 'latest'> & { latest?: Partial<Record<MetricKey, MetricPoint | null>> }, validDays = 2): ModelDetail {
  const s = {
    id: 'google/gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    vendor: 'Google',
    provider: 'google',
    apiModel: 'gemini-3.5-flash-lite',
    pinned: false,
    simulated: false,
    active: true,
    status: 'calibrating' as ModelStatus,
    daysSinceChange: 1,
    neverChanged: true,
    firstDay: '2026-12-24',
    lastDay: '2026-12-25',
    qualityTrace: [],
    lastChange: null,
    servedModel: null,
    ...summary,
    latest: { ...noLatest, ...summary.latest },
  } as ModelSummary;
  const quality = Array.from({ length: validDays }, (_, i) => point(`2026-12-${String(24 + i).padStart(2, '0')}`, 0.9));
  return { summary: s, series: { quality } } as unknown as ModelDetail;
}

/** Gemini 3.5 Flash-Lite as the live site read it on 25 Dec 2026 (/api/v1/models). */
const gemini = model({
  latest: {
    quality: point('2026-12-25', 0.9333333333333332, { ciLow: 0.8739486959646967, ciHigh: 0.9658346931390938, n: 120 }),
    ttft: point('2026-12-25', 1297.4999999999998, { n: 143 }),
    tps: point('2026-12-25', 324.3960799022059, { n: 139 }),
  },
});

const scout = model(
  { id: 'cloudflare/llama-4-scout', name: 'Llama 4 Scout on Cloudflare', vendor: 'Meta', provider: 'cloudflare', firstDay: '2026-12-25', lastDay: '2026-12-25' },
  0,
);

describe('modelDescription', () => {
  it('gives the pass rate with its day, sample and interval, then the calibration day, and drops speed that does not fit', () => {
    const d = modelDescription(gemini);
    expect(d).toBe(
      'Gemini 3.5 Flash-Lite: 93.3% pass rate on 25 Dec 2026 (120 scored answers, 95% interval 87.4–96.6%). Detector calibrating, day 2 of 7.',
    );
    expect(d).toHaveLength(134);
  });

  it('a model with no scored reading gets the fallback sentence', () => {
    const d = modelDescription(scout);
    expect(d).toBe(
      'Llama 4 Scout on Cloudflare has no scored reading yet. It joined the daily run on 25 Dec 2026; a reading appears after its first run with valid answers.',
    );
    expect(d).toHaveLength(152);
  });

  it('adds the same day’s speed when it fits', () => {
    const d = modelDescription(
      model({
        name: 'Gemma 4 31B',
        status: 'watching',
        latest: {
          quality: point('2026-12-25', 0.95, { ciLow: 0.895, ciHigh: 0.977, n: 120 }),
          ttft: point('2026-12-25', 812),
          tps: point('2026-12-25', 38.56),
        },
      }),
    );
    expect(d).toBe('Gemma 4 31B: 95.0% pass rate on 25 Dec 2026 (120 scored answers, 95% interval 89.5–97.7%). Watching, not flagged. First token in 812 ms, 39 tokens/s.');
  });

  it('leaves out a speed reading from another day', () => {
    const d = modelDescription(
      model({
        name: 'Gemma 4 26B',
        status: 'watching',
        latest: {
          quality: point('2026-12-24', 0.94, { ciLow: 0.88, ciHigh: 0.97, n: 120 }),
          ttft: point('2026-12-25', 475),
          tps: point('2026-12-25', 50.2),
        },
      }),
    );
    expect(d).not.toContain('First token');
    expect(d).toContain('on 24 Dec 2026');
  });

  it('states each detector state in a few words', () => {
    const q = { quality: point('2026-12-25', 0.9, { ciLow: 0.85, ciHigh: 0.94, n: 120 }) };
    const stable = model({ name: 'GLM-4.5-Flash', status: 'stable', firstDay: '2026-12-14', daysSinceChange: 11, latest: q });
    expect(modelDescription(stable)).toContain('No change detected in 12 days of tracking.');
    const change = { id: 'c1', detectedDay: '2026-12-20', kind: 'shift', metric: 'quality' } as ChangeSummary;
    expect(modelDescription(model({ name: 'GLM-4.5-Flash', status: 'changed', lastChange: change, neverChanged: false, latest: q }))).toContain(
      'Change flagged on 20 Dec 2026.',
    );
    expect(modelDescription(model({ name: 'GLM-4.5-Flash', active: false, latest: q }))).toContain('No longer tracked.');
  });

  it('starts with "Simulated model." for a simulated model', () => {
    const sim = model({ name: 'Meridian Pro', simulated: true, provider: 'mock', latest: gemini.summary.latest });
    expect(modelDescription(sim).startsWith('Simulated model. Meridian Pro: 93.3% pass rate')).toBe(true);
    expect(modelDescription(model({ name: 'Meridian Pro', simulated: true }, 0)).startsWith('Simulated model. Meridian Pro has no scored reading yet.')).toBe(true);
  });

  it('is never longer than 160 characters, for every configured name and state', () => {
    const statuses: ModelStatus[] = ['calibrating', 'stable', 'watching', 'changed', 'no_data'];
    const change = { id: 'c1', detectedDay: '2026-12-20', kind: 'alias', metric: 'quality' } as ChangeSummary;
    const latest = {
      quality: point('2026-12-25', 1, { ciLow: 0.9999, ciHigh: 1, n: 12_000 }),
      ttft: point('2026-12-25', 25_501),
      tps: point('2026-12-25', 1400.48),
    };
    for (const spec of TRACKED_MODELS) {
      for (const status of statuses) {
        for (const simulated of [false, true]) {
          for (const active of [true, false]) {
            const base = { name: spec.name, vendor: spec.vendor, status, simulated, active, daysSinceChange: 1234, neverChanged: false, lastChange: change };
            expect(modelDescription(model({ ...base, latest })).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
            expect(modelDescription(model(base, 0)).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
          }
        }
      }
    }
    expect(modelDescription(model({ name: 'A'.repeat(200), latest })).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });
});

describe('readingSentence', () => {
  it('opens the model page with the dated pass rate, its sample and interval, then the same day’s speed', () => {
    expect(readingSentence(gemini, 'Noisefloor')).toBe(
      'On 25 Dec 2026, Gemini 3.5 Flash-Lite had a pass rate of 93.3% across 120 scored answers (95% interval 87.4–96.6%) in Noisefloor’s daily run of fixed questions. Median time to first token was 1.30 s and output speed 324 tokens/s.',
    );
  });

  it('leaves out a speed reading from another day', () => {
    const d = model({
      latest: { quality: point('2026-12-24', 0.94, { ciLow: 0.88, ciHigh: 0.97, n: 120 }), ttft: point('2026-12-24', 475), tps: point('2026-12-25', 50.2) },
    });
    expect(readingSentence(d, 'Noisefloor')).toBe(
      'On 24 Dec 2026, Gemini 3.5 Flash-Lite had a pass rate of 94.0% across 120 scored answers (95% interval 88.0–97.0%) in Noisefloor’s daily run of fixed questions.',
    );
  });

  it('is null with no quality reading, for a simulated model and for a model no longer tracked', () => {
    expect(readingSentence(scout, 'Noisefloor')).toBeNull();
    expect(readingSentence(model({ simulated: true, latest: gemini.summary.latest }), 'Noisefloor')).toBeNull();
    expect(readingSentence(model({ active: false, latest: gemini.summary.latest }), 'Noisefloor')).toBeNull();
  });
});

describe('isPublishable', () => {
  it('needs a real model with a quality reading', () => {
    expect(isPublishable(gemini.summary)).toBe(true);
    expect(isPublishable(scout.summary)).toBe(false);
    expect(isPublishable({ ...gemini.summary, simulated: true })).toBe(false);
  });
});

describe('testedModels and indexedModels', () => {
  const retired = { ...gemini.summary, id: 'google/retired', active: false };
  const simulated = { ...gemini.summary, id: 'mock/demo', simulated: true };
  const models = [scout.summary, retired, simulated, gemini.summary];

  it('keep the order and drop retired and simulated models; an indexed one also has a reading', () => {
    expect(testedModels(models)).toEqual([scout.summary, gemini.summary]);
    expect(indexedModels(models)).toEqual([gemini.summary]);
  });
});

describe('baseModelName', () => {
  it('drops the host a model is served by', () => {
    expect(baseModelName('Gemma 4 26B on Cloudflare')).toBe('Gemma 4 26B');
    expect(baseModelName('Nemotron 3.5 Super VL via Kilo')).toBe('Nemotron 3.5 Super VL');
    expect(baseModelName('GLM-4.7-Flash')).toBe('GLM-4.7-Flash');
  });
});

describe('relatedModels', () => {
  const m = (id: string, name: string, vendor: string, extra: Partial<ModelSummary> = {}) => ({ id, name, vendor, active: true, simulated: false, ...extra });
  const all = [
    m('google/gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite', 'Google'),
    m('google/gemma-4-26b-a4b-it', 'Gemma 4 26B', 'Google'),
    m('google/gemma-4-31b-it', 'Gemma 4 31B', 'Google'),
    m('cloudflare/gemma-4-26b', 'Gemma 4 26B on Cloudflare', 'Google'),
    m('zai/glm-4.7-flash', 'GLM-4.7-Flash', 'Z.ai'),
    m('cloudflare/glm-4.7-flash', 'GLM-4.7-Flash on Cloudflare', 'Z.ai'),
    m('kilo/nemotron-3.5-super-vl', 'Nemotron 3.5 Super VL via Kilo', 'NVIDIA'),
    m('google/old', 'Gemini Old', 'Google', { active: false }),
    m('mock/meridian', 'Meridian Pro', 'Google', { simulated: true }),
  ];
  const ids = (list: Array<{ id: string }>) => list.map((x) => x.id);

  it('links the same model on another host first, then the rest of its maker’s tracked models', () => {
    const r = relatedModels(all[1], all);
    expect(ids(r.sameModel)).toEqual(['cloudflare/gemma-4-26b']);
    expect(ids(r.sameVendor)).toEqual(['google/gemini-3.5-flash-lite', 'google/gemma-4-31b-it']);
    expect(ids(relatedModels(all[3], all).sameModel)).toEqual(['google/gemma-4-26b-a4b-it']);
    expect(ids(relatedModels(all[5], all).sameModel)).toEqual(['zai/glm-4.7-flash']);
  });

  it('finds nothing for a model with no relative', () => {
    expect(relatedModels(all[6], all)).toEqual({ sameModel: [], sameVendor: [] });
  });
});

describe('change page text', () => {
  const change = {
    id: 'c1',
    modelId: 'google/gemini-3.5-flash-lite',
    modelName: 'Gemini 3.5 Flash-Lite',
    vendor: 'Google',
    simulated: false,
    metric: 'quality',
    kind: 'shift',
    direction: 'down',
    onsetDay: '2026-12-20',
    detectedDay: '2026-12-22',
    before: 0.93,
    after: 0.88,
    delta: -0.05,
    ciLow: -0.08,
    ciHigh: -0.02,
    pValue: 0.001,
    z: -3.2,
    nBefore: 840,
    nAfter: 360,
    partOfShift: null,
  } as ChangeSummary;

  it('titles a change with its model, what moved and the day it was detected', () => {
    expect(changePageTitle(change)).toBe('Gemini 3.5 Flash-Lite: quality dropped, 22 Dec 2026');
  });

  it('says in a page title that a model is simulated', () => {
    expect(changePageTitle({ ...change, modelName: 'Meridian Pro', simulated: true })).toBe('Meridian Pro (simulated): quality dropped, 22 Dec 2026');
    expect(modelPageTitle({ name: 'Meridian Pro', simulated: true })).toBe('Meridian Pro (simulated): daily API quality and speed');
    expect(modelPageTitle({ name: 'Gemma 4 26B', simulated: false })).toBe('Gemma 4 26B: daily API quality and speed');
  });

  it('starts the description with the model name, after "Simulated model." where it applies', () => {
    expect(changePageDescription({ ...change, evidence: {} })).toBe(
      'Gemini 3.5 Flash-Lite: Quality dropped 5.0 points, from 93.0% to 88.0%, starting around 20 Dec 2026 and flagged on 22 Dec 2026. 95% interval for the change: −8.0 to −2.0 pts.',
    );
    expect(changePageDescription({ ...change, simulated: true, evidence: {} }).startsWith('Simulated model. Gemini 3.5 Flash-Lite: ')).toBe(true);
  });
});
