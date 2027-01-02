import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_MODELS } from '@/config/models';
import { runConfig } from '@/config/monitoring';
import type { Complete } from '@/core/providers';
import { createMockComplete } from '@/core/providers/mock';
import { CORE_SUITE } from '@/core/suite';
import type { CompletionErrorKind, ModelSpec } from '@/core/types';
import type { Db } from '@/db/client';
import { models, runs, samples } from '@/db/schema';
import { createTestDb } from '@/db/testing';
import { harnessVersion, runModel, runModelPasses, shouldRepeat, syncModels, type RunOutcome } from './runner';

const DAY = '2026-12-01';
const spec = DEMO_MODELS.find((m) => m.id === 'mock/halcyon-2')!;
const answers = new Map(CORE_SUITE.items.map((i) => [i.prompt, { pass: i.reference, fail: i.wrong, refusalProbe: i.category === 'refusal' }]));
const mock = () => createMockComplete({ now: () => Date.parse(`${DAY}T06:00:00Z`), anchorDay: DAY, oracle: (p) => answers.get(p), seed: 1 });
const failing =
  (kind: CompletionErrorKind): Complete =>
  async () => ({ ok: false, error: { kind, message: `simulated ${kind}`, httpStatus: 401, retryable: false }, latencyMs: 5, attempts: 1 });
const run = (db: Db, complete: Complete, reps = 1) => runModel(db, { spec, complete, apiKey: 'k', day: DAY, reps, trigger: 'manual' });
const items = CORE_SUITE.items.length;

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await syncModels(db, [spec]);
});

describe('harnessVersion', () => {
  it('depends on extraBody but not on its key order', () => {
    expect(harnessVersion({})).toBe(harnessVersion({ extraBody: {} }));
    expect(harnessVersion({ extraBody: { a: 1, b: { c: 2, d: 3 } } })).toBe(harnessVersion({ extraBody: { b: { d: 3, c: 2 }, a: 1 } }));
    expect(harnessVersion({ extraBody: { reasoning_effort: 'low' } })).not.toBe(harnessVersion({}));
  });

  it('hashes compact JSON with keys sorted at every depth, so stored series keep their version', () => {
    const extraBody = { z: [{ y: 1, x: null }], a: { c: 'é', b: true } };
    const json = '{"a":{"b":true,"c":"é"},"z":[{"x":null,"y":1}]}';
    const expected = createHash('sha256').update(`${CORE_SUITE.version}\n${runConfig.maxOutputTokens}\n${json}`).digest('hex').slice(0, 12);
    expect(harnessVersion({ extraBody })).toBe(expected);
  });
});

describe('syncModels', () => {
  it('upserts models and retires absent models of the same kind only', async () => {
    const real: ModelSpec = { id: 'openai/x', provider: 'openai', apiModel: 'x', name: 'X', vendor: 'OpenAI', pinned: false, pricing: null };
    await syncModels(db, [real]);
    await syncModels(db, [{ ...spec, name: 'Renamed' }, DEMO_MODELS[1]]);
    await syncModels(db, [{ ...real, name: 'X2' }, { ...real, id: 'openai/y' }]);
    await syncModels(db, [{ ...real, id: 'openai/y' }]);
    const rows = Object.fromEntries((await db.select().from(models)).map((m) => [m.id, m]));
    expect(rows['openai/x']).toMatchObject({ name: 'X2', active: false, simulated: false });
    expect(rows['openai/y'].active).toBe(true);
    expect(rows[spec.id]).toMatchObject({ name: 'Renamed', active: true, simulated: true });
    expect(rows[DEMO_MODELS[1].id].active).toBe(true);
  });
});

describe('runModel', () => {
  it('tops up a partial run without sampling any pair twice', async () => {
    const complete = mock();
    const first = await run(db, complete, 1);
    expect(first).toMatchObject({ planned: items, sent: items, stopped: null });
    const second = await run(db, complete, 3);
    expect(second).toMatchObject({ runId: first.runId, planned: 3 * items, sent: 2 * items });
    expect(second.ok + second.errors).toBe(3 * items);
    const third = await run(db, complete, 3);
    expect(third.sent).toBe(0);
    expect(await db.$count(samples)).toBe(3 * items);
    const [r] = await db.select().from(runs);
    expect(r).toMatchObject({ status: 'complete', plannedSamples: 3 * items, suiteVersion: harnessVersion(spec) });
    expect(r.finishedAt).toBeInstanceOf(Date);
  });

  it('stores provider errors as errors, never as failed tests, and retries them on a re-run', async () => {
    const good = mock();
    let calls = 0;
    const flaky: Complete = async (req) => (++calls % 4 === 0 ? failing('rate_limit')(req) : good(req));
    const outcome = await run(db, flaky);
    expect(outcome.errors).toBe(items / 4);
    const errors = await db.select().from(samples).where(eq(samples.ok, false));
    expect(errors).toHaveLength(items / 4);
    for (const e of errors) expect(e).toMatchObject({ passed: null, refused: null, errorKind: 'rate_limit', outputTokens: null, costUsd: null });
    const valid = await db.select().from(samples).where(eq(samples.ok, true));
    const qualityValid = valid.filter((s) => s.category !== 'refusal');
    expect(outcome.passRate).toBeCloseTo(qualityValid.filter((s) => s.passed).length / qualityValid.length, 10);
    expect(valid.every((s) => s.passed !== null && s.costUsd !== null && s.servedModel === 'halcyon-2-0815')).toBe(true);

    const rerun = await run(db, good);
    expect(rerun).toMatchObject({ sent: items / 4, errors: 0, ok: items });
    expect(await db.$count(samples)).toBe(items);
  });

  it('stops early when the first calls all fail with auth errors', async () => {
    const outcome = await run(db, failing('auth'), 3);
    expect(outcome.sent).toBe(3);
    // The daily run prints this in a public log, so the provider's own words stay in the database.
    expect(outcome.stopped).toBe("first 3 calls failed (auth); the provider's message is in the stored samples");
    expect((await db.select({ output: samples.output }).from(samples))[0].output).toBe('simulated auth');
    expect(await db.$count(samples)).toBe(3);
    const [r] = await db.select().from(runs);
    expect(r.status).toBe('failed');
  });

  it('does not stop early when the errors are transient', async () => {
    const outcome = await run(db, failing('rate_limit'));
    expect(outcome).toMatchObject({ sent: items, errors: items, ok: 0, passRate: null, stopped: null });
  });

  it('stores every answer, including calls still in flight when a batch is written', async () => {
    const inner = mock();
    let n = 0;
    // Uneven delays, so other lanes are mid-call each time the buffer is handed to the database.
    const slow: Complete = async (req) => {
      await new Promise((resolve) => setTimeout(resolve, n++ % 3));
      return inner(req);
    };
    const outcome = await run(db, slow, 2);
    expect(outcome.sent).toBe(items * 2);
    expect(await db.$count(samples)).toBe(items * 2);
  });
});

describe('repeat passes', () => {
  const outcome = (over: Partial<RunOutcome>): RunOutcome => ({ modelId: spec.id, runId: 'r', suiteVersion: 'v', planned: 144, sent: 144, ok: 72, errors: 72, passRate: null, stopped: null, ...over });

  it('repeats a free model that is short and whose provider answered enough of the last pass', () => {
    expect(shouldRepeat(spec, outcome({}))).toBe(true);
    expect(shouldRepeat(spec, outcome({ sent: 72, ok: 108, errors: 36 }))).toBe(true);
  });

  it('leaves alone a full model, a paid one, a stopped one and a provider that refused nearly everything', () => {
    expect(shouldRepeat(spec, outcome({ ok: 144, errors: 0 }))).toBe(false);
    expect(shouldRepeat({ ...spec, paidKey: true }, outcome({}))).toBe(false);
    expect(shouldRepeat(spec, outcome({ stopped: 'first 3 calls failed (auth)' }))).toBe(false);
    expect(shouldRepeat(spec, outcome({ ok: 30, errors: 114 }))).toBe(false);
    expect(shouldRepeat(spec, outcome({ sent: 0 }))).toBe(false);
  });

  it('sends only what is missing on each further pass, pauses before it and stops at the limit', async () => {
    const good = mock();
    let calls = 0;
    const flaky: Complete = async (req) => (++calls % 2 === 0 ? failing('rate_limit')(req) : good(req));
    const pauses: number[] = [];
    const result = await runModelPasses(db, { spec, complete: flaky, apiKey: 'k', day: DAY, reps: 1, trigger: 'schedule' }, async (ms) => void pauses.push(ms));
    expect(pauses).toEqual(Array(runConfig.repeatPasses).fill(runConfig.repeatPauseMs));
    expect(result.sent).toBeGreaterThan(items);
    expect(result.sent).toBeLessThan(items * 2);
    expect(result.ok).toBeGreaterThan(items / 2);
    expect(await db.$count(samples)).toBe(items);
  });

  it('a full first pass is the only pass', async () => {
    const pauses: number[] = [];
    const result = await runModelPasses(db, { spec, complete: mock(), apiKey: 'k', day: DAY, reps: 1, trigger: 'schedule' }, async (ms) => void pauses.push(ms));
    expect(pauses).toEqual([]);
    expect(result).toMatchObject({ sent: items, ok: items });
  });
});
