import { and, asc, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_MODELS } from '@/config/models';
import type { Complete } from '@/core/providers';
import { createMockComplete } from '@/core/providers/mock';
import { CORE_SUITE } from '@/core/suite';
import type { ModelSpec } from '@/core/types';
import type { Db } from '@/db/client';
import type { ChangeEvidence } from '@/db/read-models';
import { changeEvents, dailyMetrics } from '@/db/schema';
import { createTestDb } from '@/db/testing';
import { rebuildMetrics } from './metrics';
import { runModel, syncModels } from './runner';

const DAY_MS = 86_400_000;
const START = Date.parse('2026-03-01T00:00:00Z');
const DAYS = 52;
const day = (i: number) => new Date(START + i * DAY_MS).toISOString().slice(0, 10);
// Late enough that the quality baseline is well established: see the report on young baselines.
const ONSET = 40;

const demo = (id: string) => DEMO_MODELS.find((m) => m.id === id)!;
const steady = demo('mock/halcyon-2');
const drop: ModelSpec = { ...steady, id: 'mock/drop-test', name: 'Drop test' };
const alias = demo('mock/quill-latest');
const errors = demo('mock/tern-flash');
const slow = demo('mock/basalt-large');

const byItemPrompt = new Map(CORE_SUITE.items.map((i) => [i.prompt, i]));
const answers = new Map(CORE_SUITE.items.map((i) => [i.prompt, { pass: i.reference, fail: i.wrong, refusalProbe: i.category === 'refusal' }]));
let clock = 0;
const mock = (anchor: number, seed = 1) =>
  createMockComplete({ now: () => clock, anchorDay: day(anchor), oracle: (p) => answers.get(p), seed });

/** From `ONSET`, every fourth passing answer to a quality item is replaced by the item's wrong answer: a sustained drop of about 15 points. */
function withDrop(inner: Complete): Complete {
  let passes = 0;
  return async (req) => {
    const result = await inner(req);
    const item = byItemPrompt.get(req.prompt)!;
    if (clock < START + ONSET * DAY_MS || !result.ok || item.category === 'refusal' || result.text !== item.reference) return result;
    return ++passes % 4 === 0 ? { ...result, text: item.wrong } : result;
  };
}

const fleet: Array<{ spec: ModelSpec; complete: Complete }> = [
  { spec: steady, complete: mock(DAYS) },
  // Seed 2 so the drop model's draws differ from the steady model's, which shares its profile.
  { spec: drop, complete: withDrop(mock(DAYS, 2)) },
  // quill-latest re-points 30 days before its anchor; tern-flash has a bad error stretch 20 to 15 days before.
  { spec: alias, complete: mock(ONSET + 30) },
  { spec: errors, complete: mock(25 + 20) },
  // basalt-large slows down from 40 days before its anchor: day 30 here.
  { spec: slow, complete: mock(30 + 40) },
];

let db: Db;
const snapshot = async () => ({
  metrics: await db.select().from(dailyMetrics).orderBy(asc(dailyMetrics.modelId), asc(dailyMetrics.metric), asc(dailyMetrics.day)),
  events: await db.select().from(changeEvents).orderBy(asc(changeEvents.id)),
});
const eventsOf = (modelId: string) => db.select().from(changeEvents).where(eq(changeEvents.modelId, modelId));
const series = (modelId: string, metric: string) =>
  db.select().from(dailyMetrics).where(and(eq(dailyMetrics.modelId, modelId), eq(dailyMetrics.metric, metric))).orderBy(asc(dailyMetrics.day));

beforeAll(async () => {
  db = await createTestDb();
  await syncModels(
    db,
    fleet.map((f) => f.spec),
  );
  for (let i = 0; i < DAYS; i++) {
    clock = START + i * DAY_MS + 6 * 3_600_000;
    for (const { spec, complete } of fleet) await runModel(db, { spec, complete, apiKey: 'k', day: day(i), reps: 3, trigger: 'demo', now: () => clock });
  }
  for (const { spec } of fleet) await rebuildMetrics(db, spec.id, START);
}, 300_000);

describe('rebuildMetrics', () => {
  it('flags a sustained drop with its onset, direction and the items that moved', async () => {
    // A sharp first day is also reported as a one-day anomaly; exactly one sustained shift must follow.
    const events = await eventsOf(drop.id);
    const shifts = events.filter((e) => e.kind === 'shift');
    expect(shifts).toHaveLength(1);
    expect(events.filter((e) => e.kind !== 'shift').every((e) => e.kind === 'anomaly' && e.direction === 'down')).toBe(true);
    const [shift] = shifts;
    expect(shift).toMatchObject({ kind: 'shift', metric: 'quality', direction: 'down', id: `mock-drop-test-quality-shift-${shift.detectedDay}` });
    expect(shift.onsetDay >= day(ONSET - 1) && shift.onsetDay <= day(ONSET + 2)).toBe(true);
    expect(shift.detectedDay >= shift.onsetDay && shift.detectedDay <= day(ONSET + 7)).toBe(true);
    expect(shift.after!).toBeLessThan(shift.before!);
    expect(shift.delta!).toBeCloseTo(shift.after! - shift.before!, 10);
    expect(shift.ciLow!).toBeLessThanOrEqual(shift.delta!);
    expect(shift.delta!).toBeLessThanOrEqual(shift.ciHigh!);
    expect(shift.ciHigh!).toBeLessThan(0);
    expect(shift.nBefore! > 0 && shift.nAfter! > 0).toBe(true);
    const { movers } = shift.detail as ChangeEvidence;
    expect(movers!.length).toBeGreaterThan(0);
    expect(movers![0].delta).toBeLessThan(0);
    expect(Object.keys(movers![0]).sort()).toEqual(['after', 'before', 'delta', 'itemId']);
  });

  it('reports scalar shifts in natural units, with an interval that brackets after − before', async () => {
    const shifts = await db.select().from(changeEvents).where(and(eq(changeEvents.kind, 'shift'), eq(changeEvents.modelId, slow.id)));
    const ttft = shifts.find((e) => e.metric === 'ttft')!;
    expect(ttft).toMatchObject({ direction: 'up', detail: null });
    // basalt-large's time to first token goes from about 900 ms to 1.5 times that.
    expect(ttft.before!).toBeGreaterThan(700);
    expect(ttft.before!).toBeLessThan(1100);
    expect(ttft.after! / ttft.before!).toBeGreaterThan(1.3);
    expect(ttft.after! / ttft.before!).toBeLessThan(1.7);
    expect(shifts.some((e) => e.metric === 'tps' && e.direction === 'down')).toBe(true);
    for (const e of shifts) {
      expect(e.delta!).toBeCloseTo(e.after! - e.before!, 9);
      expect(e.ciLow!).toBeLessThanOrEqual(e.delta!);
      expect(e.delta!).toBeLessThanOrEqual(e.ciHigh!);
    }
  });

  it('raises nothing for a steady model and stores scalars in natural units', async () => {
    expect(await eventsOf(steady.id)).toEqual([]);
    const ttft = await series(steady.id, 'ttft');
    expect(ttft).toHaveLength(DAYS);
    expect(ttft.at(-1)!.value).toBeGreaterThan(400);
    expect(ttft.at(-1)!.value).toBeLessThan(900);
    expect(ttft.at(-1)!.baseline).toBeGreaterThan(400);
    const tokens = await series(steady.id, 'output_tokens');
    expect(tokens.at(-1)!.value).toBeGreaterThan(150);
    expect(tokens.at(-1)!.value).toBeLessThan(320);
    const quality = await series(steady.id, 'quality');
    expect(quality.slice(0, 7).every((p) => p.state === 'calibrating' && p.baseline === null)).toBe(true);
    expect((await series(steady.id, 'cost')).every((p) => p.value > 0)).toBe(true);
    expect(await series(steady.id, 'quality.math')).toHaveLength(DAYS);
  });

  it('marks a day with too few valid samples insufficient, and errors never read as a quality drop', async () => {
    const quality = await series(errors.id, 'quality');
    const bad = [25, 26, 27, 28, 29, 30].map(day);
    expect(quality.filter((p) => p.state === 'insufficient').map((p) => p.day)).toEqual(bad);
    for (const p of quality.filter((q) => bad.includes(q.day))) expect(p).toMatchObject({ z: null, baseline: null, cusumHi: null });
    const errorRate = await series(errors.id, 'error_rate');
    expect(errorRate).toHaveLength(DAYS);
    expect(errorRate.filter((p) => bad.includes(p.day)).every((p) => p.value > 0.2 && p.state === 'insufficient')).toBe(true);
    expect((await eventsOf(errors.id)).filter((e) => e.metric === 'quality')).toEqual([]);
  });

  it('emits an alias event when the served model changes', async () => {
    const aliases = (await db.select().from(changeEvents).where(eq(changeEvents.kind, 'alias'))).map((e) => ({ ...e, createdAt: undefined }));
    expect(aliases).toEqual([
      expect.objectContaining({
        id: `mock-quill-latest-quality-alias-${day(ONSET)}`,
        modelId: alias.id,
        onsetDay: day(ONSET),
        detectedDay: day(ONSET),
        direction: null,
        detail: { servedBefore: 'quill-2026-09-14', servedAfter: 'quill-2026-11-20' },
      }),
    ]);
  });

  it('is idempotent, keeps createdAt and removes events a rebuild no longer produces', async () => {
    const before = await snapshot();
    await db.insert(changeEvents).values({ id: 'stale', modelId: steady.id, suiteVersion: 'x', metric: 'quality', kind: 'anomaly', onsetDay: day(1), detectedDay: day(1), createdAt: new Date(0) });
    for (const { spec } of fleet) {
      const result = await rebuildMetrics(db, spec.id, START + 99 * DAY_MS);
      expect(result.created).toEqual([]);
    }
    expect(await snapshot()).toEqual(before);
  });
});
