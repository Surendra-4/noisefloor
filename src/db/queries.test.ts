import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_MODELS } from '@/config/models';
import { METRIC_KEYS } from '@/config/metrics';
import { runConfig } from '@/config/monitoring';
import { CORE_SUITE } from '@/core/suite';
import { rebuildMetrics } from '@/server/pipeline/metrics';
import { syncModels } from '@/server/pipeline/runner';
import { simulateHistory } from '@/server/pipeline/simulate';
import type { Db } from './client';
import { getChange, getLatestItemOutcomes, getLatestRunTime, getModelDetail, getSiteSummary, listChanges, listModels } from './queries';
import { changeEvents, dailyMetrics, models, runs, samples } from './schema';
import { createTestDb } from './testing';

const DAY_MS = 86_400_000;
const d = (i: number) => new Date(Date.parse('2026-06-01T00:00:00Z') + i * DAY_MS).toISOString().slice(0, 10);
const plain = <T>(x: T) => expect(JSON.parse(JSON.stringify(x))).toEqual(x);

describe('on an empty database', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });

  it('every query returns its empty shape', async () => {
    expect(await getSiteSummary(db)).toEqual({
      models: [],
      daysSinceAnyChange: null,
      lastRunDay: null,
      suite: { version: CORE_SUITE.version, items: CORE_SUITE.items.length, repsPerItem: runConfig.repsPerItem },
      totalSamples: 0,
      hasSimulated: false,
    });
    expect(await listModels(db)).toEqual([]);
    expect(await listChanges(db)).toEqual([]);
    expect(await getChange(db, 'missing')).toBeNull();
    expect(await getModelDetail(db, 'missing')).toBeNull();
  });

  it('a tracked model without a completed run has no data', async () => {
    await syncModels(db, [DEMO_MODELS[0]]);
    const detail = (await getModelDetail(db, DEMO_MODELS[0].id))!;
    expect(detail.summary).toMatchObject({ status: 'no_data', daysSinceChange: null, neverChanged: false, firstDay: null, lastDay: null, qualityTrace: [], lastChange: null, servedModel: null });
    expect(Object.values(detail.summary.latest).every((p) => p === null)).toBe(true);
    expect(detail).toMatchObject({ suiteVersion: '', changes: [], items: [], power: null, harnessChanges: [] });
    expect(Object.keys(detail.series).sort()).toEqual([...METRIC_KEYS].sort());
    expect(detail.categories.map((c) => c.category)).toEqual(['reasoning', 'math', 'code', 'extraction', 'instructions', 'knowledge']);
    plain(detail);
  });
});

describe('status and days since change', () => {
  let db: Db;
  const model = (id: string, active = true) => ({ id, provider: 'p', apiModel: id, name: id, vendor: 'V', pinned: false, simulated: false, active, createdAt: new Date(0) });
  const daysOf = (modelId: string, version: string, from: number, to: number, status: 'complete' | 'failed' = 'complete') =>
    Array.from({ length: to - from + 1 }, (_, i) => ({
      id: `${modelId}-${version}-${from + i}`,
      modelId,
      suiteVersion: version,
      day: d(from + i),
      trigger: 'schedule' as const,
      status,
      plannedSamples: 432,
      startedAt: new Date(0),
    }));
  const metric = (modelId: string, version: string, name: string, day: number, state: 'calibrating' | 'stable' | 'watching' | 'insufficient') => ({
    modelId,
    suiteVersion: version,
    metric: name,
    day: d(day),
    value: 0.5,
    n: 300,
    state,
  });
  const event = (modelId: string, kind: 'shift' | 'anomaly' | 'alias', name: string, day: number, version = 'v1') => ({
    id: `${modelId}-${name}-${kind}-${d(day)}`,
    modelId,
    suiteVersion: version,
    metric: name,
    kind,
    direction: kind === 'alias' ? null : ('down' as const),
    onsetDay: d(day - 1),
    detectedDay: d(day),
    createdAt: new Date(0),
  });

  beforeAll(async () => {
    db = await createTestDb();
    const ids = ['changed', 'watching', 'speed', 'alias', 'boundary', 'failed', 'harness', 'thin'];
    // 'unmeasured' was configured once and never run: a retired model with no history is not listed.
    await db.insert(models).values([...ids.map((id) => model(id)), model('inactive', false), model('unmeasured', false)]);
    await db.insert(runs).values([
      ...['changed', 'watching', 'speed', 'alias', 'boundary', 'inactive', 'thin'].flatMap((id) => daysOf(id, 'v1', 0, 9)),
      ...daysOf('failed', 'v1', 9, 9, 'failed'),
      ...daysOf('harness', 'v1', 0, 4),
      ...daysOf('harness', 'v2', 5, 9),
    ]);
    await db.insert(dailyMetrics).values([
      ...['changed', 'watching', 'alias', 'boundary', 'inactive'].map((id) => metric(id, 'v1', 'quality', 9, 'stable')),
      metric('watching', 'v1', 'refusal', 9, 'watching'),
      metric('speed', 'v1', 'quality', 9, 'calibrating'),
      // 'thin': every day so far had too few valid answers to score, so no baseline exists yet.
      metric('thin', 'v1', 'quality', 9, 'insufficient'),
      metric('speed', 'v1', 'ttft', 9, 'watching'),
      metric('harness', 'v1', 'refusal', 4, 'watching'),
      ...[5, 6, 7, 8, 9].map((i) => metric('harness', 'v2', 'quality', i, 'stable')),
    ]);
    await db.insert(changeEvents).values([
      event('changed', 'shift', 'quality', 7),
      event('changed', 'anomaly', 'quality', 9),
      event('changed', 'anomaly', 'quality', 7),
      event('changed', 'anomaly', 'refusal', 7),
      event('watching', 'shift', 'quality', 1),
      event('speed', 'shift', 'ttft', 8),
      event('speed', 'anomaly', 'quality', 9),
      event('alias', 'alias', 'quality', 4),
      event('boundary', 'shift', 'output_tokens', 2),
    ]);
  });

  it('follows the ModelStatus rules', async () => {
    const list = await listModels(db);
    const by = Object.fromEntries(list.map((m) => [m.id, m]));
    expect(list.map((m) => m.id)).toEqual(['alias', 'boundary', 'changed', 'failed', 'harness', 'speed', 'thin', 'watching', 'inactive']);
    expect(by.changed).toMatchObject({ status: 'changed', daysSinceChange: 2, neverChanged: false, firstDay: d(0), lastDay: d(9) });
    expect(by.changed.lastChange).toMatchObject({ id: 'changed-quality-shift-' + d(7), kind: 'shift', modelName: 'changed', simulated: false });
    expect(by.watching).toMatchObject({ status: 'watching', daysSinceChange: 8, neverChanged: false });
    // A speed shift and a one-day anomaly are not behaviour changes.
    expect(by.speed).toMatchObject({ status: 'calibrating', daysSinceChange: 9, neverChanged: true, lastChange: null });
    // Days too thin to score are not "no change": without a baseline the model is still calibrating.
    expect(by.thin).toMatchObject({ status: 'calibrating' });
    expect(by.alias).toMatchObject({ status: 'changed', daysSinceChange: 5 });
    expect(by.boundary).toMatchObject({ status: 'stable', daysSinceChange: 7, neverChanged: false });
    expect(by.failed).toMatchObject({ status: 'no_data', daysSinceChange: null, lastDay: null });
    // Only the current harness version's metrics count: v1's "watching" refusal is history.
    expect(by.harness).toMatchObject({ status: 'stable', firstDay: d(0), lastDay: d(9) });
    expect(by.harness.qualityTrace.map((p) => p.day)).toEqual([5, 6, 7, 8, 9].map(d));
    expect(by.inactive).toMatchObject({ active: false, status: 'stable' });
    plain(list);
  });

  it('summarises the site', async () => {
    const summary = await getSiteSummary(db);
    expect(summary).toMatchObject({ daysSinceAnyChange: 2, lastRunDay: d(9), totalSamples: 0, hasSimulated: false });
  });

  it('has a detail only for the models it lists', async () => {
    // Configured, retired and never measured: no page, API entry or share image.
    expect(await getModelDetail(db, 'unmeasured')).toBeNull();
    // Retired with history keeps its page; tracked with no complete run yet has one too.
    expect((await getModelDetail(db, 'inactive'))?.summary).toMatchObject({ active: false, lastDay: d(9) });
    expect((await getModelDetail(db, 'failed'))?.summary).toMatchObject({ active: true, status: 'no_data' });
  });

  it('reports harness changes and the current version in the model detail', async () => {
    const detail = (await getModelDetail(db, 'harness'))!;
    expect(detail.suiteVersion).toBe('v2');
    expect(detail.harnessChanges).toEqual([d(5)]);
    expect(detail.series.quality.map((p) => p.day)).toEqual([5, 6, 7, 8, 9].map(d));
    expect(detail.series.refusal).toEqual([]);
  });

  it('links an anomaly to the shift whose window contains it', async () => {
    const part = Object.fromEntries((await listChanges(db, { modelId: 'changed' })).map((c) => [c.id, c.partOfShift]));
    expect(part).toEqual({
      [`changed-quality-shift-${d(7)}`]: null,
      [`changed-quality-anomaly-${d(7)}`]: `changed-quality-shift-${d(7)}`,
      [`changed-quality-anomaly-${d(9)}`]: null,
      [`changed-refusal-anomaly-${d(7)}`]: null,
    });
    expect((await getChange(db, `changed-quality-anomaly-${d(7)}`))!.partOfShift).toBe(`changed-quality-shift-${d(7)}`);
  });

  it('lists and filters changes newest first', async () => {
    const all = await listChanges(db);
    expect(all.map((c) => c.detectedDay)).toEqual([...all.map((c) => c.detectedDay)].sort().reverse());
    expect(all).toHaveLength(9);
    expect((await listChanges(db, { limit: 2 })).length).toBe(2);
    expect((await listChanges(db, { modelId: 'speed' })).map((c) => c.kind).sort()).toEqual(['anomaly', 'shift']);
    expect((await listChanges(db, { kinds: ['alias'] })).map((c) => c.modelId)).toEqual(['alias']);
  });
});

describe('latest item outcomes', () => {
  let db: Db;
  const items = CORE_SUITE.items;
  const model = (id: string, active = true) => ({ id, provider: 'p', apiModel: id, name: id, vendor: 'V', pinned: false, simulated: false, active, createdAt: new Date(0) });
  const run = (modelId: string, day: number, status: 'complete' | 'running' | 'failed', startedAt = day, version = 'v1') => ({
    id: `${modelId}-${version}-${day}`,
    modelId,
    suiteVersion: version,
    day: d(day),
    trigger: 'schedule' as const,
    status,
    plannedSamples: items.length,
    startedAt: new Date(startedAt * DAY_MS),
  });
  /** One sample: `true` passed, `false` failed, `null` a provider error. */
  const sample = (runId: string, itemIndex: number, result: boolean | null, rep = 0) => {
    const [modelId, version, day] = [runId.slice(0, runId.indexOf('-')), 'v1', Number(runId.split('-').at(-1))];
    return {
      runId,
      modelId,
      suiteVersion: version,
      day: d(day),
      itemId: items[itemIndex].id,
      category: items[itemIndex].category,
      rep,
      ok: result !== null,
      passed: result,
      refused: result === null ? null : false,
      errorKind: result === null ? 'server' : null,
      createdAt: new Date(0),
    };
  };
  /** Every item passed, except the listed overrides. */
  const fullRun = (runId: string, overrides: Record<number, boolean | null> = {}) =>
    items.map((_, i) => sample(runId, i, i in overrides ? overrides[i] : true));

  beforeAll(async () => {
    db = await createTestDb();
    await db.insert(models).values([model('steady'), model('fresh'), model('first'), model('topup'), model('outage'), model('repeats'), model('harness'), model('retired', false)]);
    await db.insert(runs).values([
      run('steady', 1, 'complete'),
      run('steady', 2, 'complete'),
      run('first', 2, 'running'),
      run('topup', 1, 'complete'),
      run('topup', 2, 'running'),
      run('outage', 1, 'complete'),
      run('outage', 2, 'failed'),
      run('repeats', 2, 'complete'),
      run('retired', 1, 'complete'),
      // A new harness version started a second run on the same day, after the first completed.
      run('harness', 2, 'complete'),
      run('harness', 2, 'running', 2.5, 'v2'),
    ]);
    const last = items.length - 1;
    await db.insert(samples).values([
      // Day 1 is older and must not be read: everything failed that day.
      ...items.map((_, i) => sample('steady-v1-1', i, false)),
      // Day 2: item 0 failed, item 1 errored, item 2 was never sent, the last item failed.
      ...fullRun('steady-v1-2', { 0: false, 1: null, [last]: false }).filter((s) => s.itemId !== items[2].id),
      ...fullRun('first-v1-2').slice(0, 10),
      ...fullRun('topup-v1-1', { 3: false }),
      ...fullRun('topup-v1-2'),
      ...fullRun('outage-v1-1'),
      ...fullRun('outage-v1-2', { 0: null }),
      // Two repeats: item 0 failed once of two, item 1 errored once and failed on the valid repeat.
      ...fullRun('repeats-v1-2', { 0: false, 1: false }),
      ...fullRun('repeats-v1-2').map((s) => ({ ...s, rep: 1 })).map((s, i) => (i === 1 ? { ...s, ok: false, passed: null, errorKind: 'timeout' } : s)),
      ...fullRun('retired-v1-1', { 5: false }),
      ...fullRun('harness-v1-2'),
    ]);
  });

  it('is empty on an empty database', async () => {
    expect((await getLatestItemOutcomes(await createTestDb())).size).toBe(0);
  });

  it('returns each model’s latest complete run in suite order, with provider errors as gaps', async () => {
    const all = await getLatestItemOutcomes(db);
    expect([...all.keys()].sort()).toEqual(['first', 'fresh', 'harness', 'outage', 'repeats', 'retired', 'steady', 'topup']);

    const steady = all.get('steady')!;
    expect(steady).toMatchObject({ day: d(2), running: false });
    expect(steady.outcomes).toHaveLength(items.length);
    expect(steady.outcomes!.slice(0, 4)).toEqual([1, null, null, 0]);
    expect(steady.outcomes!.at(-1)).toBe(1);
    expect(steady.outcomes!.filter((o) => o === 1)).toHaveLength(2);
    expect(steady.outcomes!.filter((o) => o === null)).toHaveLength(2);

    // A failed run is not a reading: the last complete one stands.
    expect(all.get('outage')).toEqual({ day: d(1), outcomes: items.map(() => 0), running: false });
    expect(all.get('retired')).toMatchObject({ day: d(1), running: false });
    expect(all.get('retired')!.outcomes![5]).toBe(1);
  });

  it('averages repeats over valid samples only', async () => {
    const { outcomes } = (await getLatestItemOutcomes(db)).get('repeats')!;
    expect(outcomes!.slice(0, 3)).toEqual([0.5, 1, 0]);
  });

  it('flags a run in progress after the latest complete one', async () => {
    const all = await getLatestItemOutcomes(db);
    expect(all.get('fresh')).toEqual({ day: null, outcomes: null, running: false });
    // Partial samples of a running first run are not shown.
    expect(all.get('first')).toEqual({ day: null, outcomes: null, running: true });
    const topup = all.get('topup')!;
    expect(topup).toMatchObject({ day: d(1), running: true });
    expect(topup.outcomes![3]).toBe(1);
    expect(all.get('harness')).toEqual({ day: d(2), outcomes: items.map(() => 0), running: true });
  });
});

describe('latest run time', () => {
  const at = (day: number, time: string) => new Date(`${d(day)}T${time}Z`);
  const model = (id: string) => ({ id, provider: 'p', apiModel: id, name: id, vendor: 'V', pinned: false, simulated: false, active: true, createdAt: new Date(0) });
  const run = (modelId: string, day: number, status: 'complete' | 'running' | 'failed', finishedAt: Date | null) => ({
    id: `${modelId}-${day}`,
    modelId,
    suiteVersion: 'v1',
    day: d(day),
    trigger: 'schedule' as const,
    status,
    plannedSamples: 1,
    startedAt: at(day, '03:00:00'),
    finishedAt,
  });

  it('is null before the first complete run', async () => {
    const db = await createTestDb();
    expect(await getLatestRunTime(db)).toBeNull();
    await db.insert(models).values(model('a'));
    await db.insert(runs).values(run('a', 1, 'running', null));
    expect(await getLatestRunTime(db)).toBeNull();
  });

  it('gives the last finish among the latest day’s complete runs, ignoring failed runs and other days', async () => {
    const db = await createTestDb();
    await db.insert(models).values(['a', 'b', 'c', 'd', 'e'].map(model));
    await db.insert(runs).values([
      run('a', 1, 'complete', at(1, '06:10:00')),
      run('a', 2, 'complete', at(2, '05:12:00')),
      run('b', 2, 'complete', at(2, '05:40:30')),
      // A failed run finished later, but it is not a result.
      run('c', 2, 'failed', at(2, '07:00:00')),
      // The next day's run has started; day 2 is still the latest with results.
      run('d', 3, 'running', null),
    ]);
    expect(await getLatestRunTime(db)).toEqual({ day: d(2), finishedAt: '2026-06-03T05:40:30.000Z', running: false });

    // A run of the same day still going: the day's run is not finished.
    await db.insert(runs).values(run('e', 2, 'running', null));
    expect(await getLatestRunTime(db)).toMatchObject({ day: d(2), running: true });
  });
});

describe('on simulated history', () => {
  let db: Db;
  const specs = DEMO_MODELS.filter((m) => m.id === 'mock/halcyon-2' || m.id === 'mock/quill-latest');

  beforeAll(async () => {
    db = await createTestDb();
    await syncModels(db, specs);
    // quill-latest re-points 30 days before the end day, so a 32-day history contains the alias event.
    await simulateHistory(db, { specs, days: 32, endDay: '2026-06-30' });
    for (const s of specs) await rebuildMetrics(db, s.id);
  }, 300_000);

  it('returns the documented shapes', async () => {
    const summary = await getSiteSummary(db);
    expect(summary.models.map((m) => m.id)).toEqual(['mock/halcyon-2', 'mock/quill-latest']);
    expect(summary).toMatchObject({ lastRunDay: '2026-06-30', hasSimulated: true });
    // Two models, 32 days, the configured plan, less a few simulated provider errors.
    expect(summary.totalSamples).toBeGreaterThan(2 * 32 * CORE_SUITE.items.length * runConfig.repsPerItem * 0.9);
    const halcyon = summary.models[0];
    // Steady, but a noisy stream may be "watching"; the status rules are tested above.
    expect(['stable', 'watching']).toContain(halcyon.status);
    expect(halcyon).toMatchObject({ firstDay: '2026-05-30', lastDay: '2026-06-30', daysSinceChange: 31, neverChanged: true, servedModel: 'halcyon-2-0815' });
    expect(halcyon.qualityTrace).toHaveLength(30);
    expect(METRIC_KEYS.every((k) => halcyon.latest[k]?.day === '2026-06-30')).toBe(true);
    expect(summary.models[1]).toMatchObject({ servedModel: 'quill-2026-11-20', lastChange: expect.objectContaining({ kind: 'alias' }) });
    plain(summary);

    const detail = (await getModelDetail(db, 'mock/halcyon-2'))!;
    expect(METRIC_KEYS.every((k) => detail.series[k].length === 32)).toBe(true);
    expect(detail.categories.every((c) => c.series.length === 32)).toBe(true);
    expect(detail.items).toHaveLength(CORE_SUITE.items.length);
    // Per item: the last 30 days at the configured repeats, less a few simulated provider errors.
    const trials = 30 * runConfig.repsPerItem;
    expect(detail.items.every((i) => i.n >= trials * 0.9 && i.n <= trials && i.passes <= i.n)).toBe(true);
    const power = detail.power!;
    expect(power.sePerDay).toBeGreaterThan(0.01);
    expect(power.sePerDay).toBeLessThan(0.04);
    expect(power.delays.map((p) => p.shift)).toEqual([0.02, 0.03, 0.05, 0.08, 0.12, 0.2]);
    const delays = power.delays.map((p) => p.expectedDays);
    expect(delays).toEqual([...delays].sort((a, b) => b - a));
    plain(detail);

    const [change] = await listChanges(db);
    const full = (await getChange(db, change.id))!;
    expect(full).toMatchObject({ ...change, evidence: { servedBefore: 'quill-2026-09-14', servedAfter: 'quill-2026-11-20' } });
    expect(full.series.length).toBeGreaterThan(20);
    expect(full.series.every((p) => p.day >= '2026-05-01')).toBe(true);
    plain(full);
  });
});
