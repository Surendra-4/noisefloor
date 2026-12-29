import { describe, expect, it, vi } from 'vitest';
import type { ChangeSummary } from '@/db/read-models';

const data = vi.hoisted(() => ({ changes: [] as unknown[] }));

vi.mock('../_lib/data', () => ({
  loadSiteSummary: async () => ({ lastRunDay: '2026-12-25' }),
  loadChanges: async () => data.changes,
}));

const { GET } = await import('./route');

const change = (modelName: string, simulated: boolean): ChangeSummary => ({
  id: `${simulated ? 'mock' : 'google'}-quality-shift-2026-12-25`,
  modelId: simulated ? 'mock/model' : 'google/model',
  modelName,
  vendor: 'V',
  simulated,
  metric: 'quality',
  kind: 'shift',
  direction: 'up',
  onsetDay: '2026-12-20',
  detectedDay: '2026-12-25',
  before: 0.61,
  after: 0.66,
  delta: 0.05,
  ciLow: 0.02,
  ciHigh: 0.07,
  pValue: 0.001,
  z: 3.2,
  nBefore: 840,
  nAfter: 360,
  partOfShift: null,
});

describe('GET /changes.xml', () => {
  it('says in the title and in the summary that an entry is about a simulated model', async () => {
    data.changes = [change('Quill Latest', true), change('Real Model', false)];
    const body = await (await GET()).text();
    expect(body).toContain('<title>Quill Latest (simulated): quality rose</title>');
    expect(body).toContain('<summary>Simulated model. Quality rose 5.0 points');
    expect(body).toContain('<title>Real Model: quality rose</title>');
    expect(body.match(/simulated/gi)).toHaveLength(2);
  });
});
