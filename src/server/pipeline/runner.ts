import { createHash, randomUUID } from 'node:crypto';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { costUsd } from '@/config/models';
import { runConfig } from '@/config/monitoring';
import type { Complete } from '@/core/providers';
import { canonical, CORE_SUITE, type SuiteItem } from '@/core/suite';
import { evaluateChecks } from '@/core/suite/checks';
import type { CompletionErrorKind, CompletionResult, Day, ModelSpec } from '@/core/types';
import type { Db } from '@/db/client';
import { models, runs, samples } from '@/db/schema';
import { mapLimit, pacer } from '@/server/pool';

/**
 * Results are comparable only when the model was asked the same thing the same way: the suite,
 * the default output cap (not part of the suite hash) and the model's extra request fields.
 */
export function harnessVersion(spec: Pick<ModelSpec, 'extraBody'>): string {
  // Sorted keys, so property order in the config does not start a new series.
  return createHash('sha256').update(`${CORE_SUITE.version}\n${runConfig.maxOutputTokens}\n${canonical(spec.extraBody ?? {})}`).digest('hex').slice(0, 12);
}

/**
 * Upserts the given models and marks absent ones inactive (their history stays). Real and simulated
 * models come from separate lists, so a sync only deactivates models of its own kind: seeding the
 * demo into a dev database must not retire the real models.
 */
export async function syncModels(db: Db, specs: readonly ModelSpec[]): Promise<void> {
  const simulated = specs.some((s) => s.simulated);
  const ids = specs.map((s) => s.id);
  await db.batch([
    db
      .update(models)
      .set({ active: false })
      .where(and(eq(models.simulated, simulated), ids.length > 0 ? notInArray(models.id, ids) : undefined)),
    ...specs.map((s) => {
      const fields = { provider: s.provider, apiModel: s.apiModel, name: s.name, vendor: s.vendor, pinned: s.pinned, simulated: s.simulated ?? false, active: true };
      return db
        .insert(models)
        .values({ id: s.id, ...fields, createdAt: new Date() })
        .onConflictDoUpdate({ target: models.id, set: fields });
    }),
  ]);
}

export interface RunModelInput {
  spec: ModelSpec;
  complete: Complete;
  apiKey: string;
  day: Day;
  reps: number;
  trigger: 'schedule' | 'manual' | 'demo';
  /** Clock for stored timestamps; the demo seed injects a simulated one. */
  now?: () => number;
  /** Git commit of the harness, stored on the run. */
  harnessRef?: string | null;
}

export interface RunOutcome {
  modelId: string;
  runId: string;
  suiteVersion: string;
  planned: number;
  /** Calls sent by this invocation (a re-run only sends what is missing). */
  sent: number;
  /** Totals over the whole run, earlier invocations included. */
  ok: number;
  errors: number;
  /** Pass share of valid responses on quality (non-refusal) items; null with none. */
  passRate: number | null;
  /** Why the run was stopped early, or null. Printed in public CI logs, so it never quotes the provider, whose message can name the account. */
  stopped: string | null;
}

/** A bad key or model id fails every call the same way; stop before it burns the whole plan. */
const FATAL = new Set<CompletionErrorKind>(['auth', 'not_found']);

type SampleRow = typeof samples.$inferInsert;

/**
 * One run per (model, day, harness version). Sends only the (item, rep) pairs that have no valid
 * sample yet, so a re-run tops up a partial day and retries pairs that errored, never sampling a
 * pair twice. A provider error is stored as `ok = false` with a null `passed`.
 */
export async function runModel(db: Db, input: RunModelInput): Promise<RunOutcome> {
  const { spec, complete, apiKey, day, reps, trigger, now = Date.now, harnessRef = null } = input;
  const suiteVersion = harnessVersion(spec);
  const planned = CORE_SUITE.items.length * reps;

  const [run] = await db
    .insert(runs)
    .values({ id: randomUUID(), modelId: spec.id, suiteVersion, day, trigger, status: 'running', plannedSamples: planned, harnessRef, startedAt: new Date(now()) })
    .onConflictDoUpdate({
      target: [runs.modelId, runs.day, runs.suiteVersion],
      set: { status: 'running', plannedSamples: planned, finishedAt: null },
    })
    .returning({ id: runs.id });

  const done = await db
    .select({ itemId: samples.itemId, rep: samples.rep })
    .from(samples)
    .where(and(eq(samples.runId, run.id), eq(samples.ok, true)));
  const have = new Set(done.map((s) => `${s.itemId}\n${s.rep}`));
  const missing: Array<{ item: SuiteItem; rep: number }> = [];
  for (let rep = 0; rep < reps; rep++) {
    for (const item of CORE_SUITE.items) if (!have.has(`${item.id}\n${rep}`)) missing.push({ item, rep });
  }

  const pace = spec.requestsPerMinute ? pacer(60_000 / spec.requestsPerMinute) : null;
  const lanes = Math.min(runConfig.concurrency, spec.concurrency ?? runConfig.concurrency);
  const call = async ({ item, rep }: { item: SuiteItem; rep: number }): Promise<SampleRow> => {
    await pace?.();
    const result = await complete({
      provider: spec.provider,
      apiModel: spec.apiModel,
      apiKey,
      system: item.system,
      prompt: item.prompt,
      maxOutputTokens: item.maxOutputTokens ?? runConfig.maxOutputTokens,
      timeoutMs: runConfig.timeoutMs,
      extraBody: spec.extraBody,
      retryDelayMs: spec.retryDelayMs,
    });
    return toRow(result, item, spec, { runId: run.id, modelId: spec.id, suiteVersion, day, itemId: item.id, category: item.category, rep, createdAt: new Date(now()) });
  };

  const probe = await mapLimit(missing.slice(0, runConfig.probeCalls), lanes, call);
  await insertSamples(db, probe);
  const fatal = probe.length === runConfig.probeCalls && probe.every((r) => !r.ok && FATAL.has(r.errorKind as CompletionErrorKind));
  if (!fatal) {
    let buffer: SampleRow[] = [];
    let writes = Promise.resolve();
    const flush = () => {
      const rows = buffer;
      buffer = [];
      writes = writes.then(() => insertSamples(db, rows));
      return writes;
    };
    await mapLimit(missing.slice(runConfig.probeCalls), lanes, async (pair) => {
      // Await before touching `buffer`: `buffer.push(await ...)` binds the array first, and a flush
      // during the call swaps it, so the row would land in a batch that was already written.
      const row = await call(pair);
      buffer.push(row);
      if (buffer.length >= runConfig.insertBatch) await flush();
    });
    await flush();
  }

  await db
    .update(runs)
    .set({ status: fatal ? 'failed' : 'complete', finishedAt: new Date(now()) })
    .where(eq(runs.id, run.id));

  const [totals] = await db
    .select({
      ok: sql<number>`coalesce(sum(${samples.ok}), 0)`,
      errors: sql<number>`coalesce(sum(1 - ${samples.ok}), 0)`,
      qualityOk: sql<number>`coalesce(sum(case when ${samples.ok} and ${samples.category} != 'refusal' then 1 else 0 end), 0)`,
      qualityPassed: sql<number>`coalesce(sum(case when ${samples.passed} and ${samples.category} != 'refusal' then 1 else 0 end), 0)`,
    })
    .from(samples)
    .where(eq(samples.runId, run.id));

  return {
    modelId: spec.id,
    runId: run.id,
    suiteVersion,
    planned,
    sent: fatal ? probe.length : missing.length,
    ok: totals.ok,
    errors: totals.errors,
    passRate: totals.qualityOk > 0 ? totals.qualityPassed / totals.qualityOk : null,
    stopped: fatal ? `first ${runConfig.probeCalls} calls failed (${probe[0].errorKind}); the provider's message is in the stored samples` : null,
  };
}

function toRow(
  result: CompletionResult,
  item: SuiteItem,
  spec: ModelSpec,
  key: Pick<SampleRow, 'runId' | 'modelId' | 'suiteVersion' | 'day' | 'itemId' | 'category' | 'rep' | 'createdAt'>,
): SampleRow {
  if (!result.ok) {
    // The error message goes in `output` so a failed day can be diagnosed from the database.
    return { ...key, ok: false, passed: null, refused: null, errorKind: result.error.kind, latencyMs: Math.round(result.latencyMs), output: result.error.message };
  }
  const grade = evaluateChecks(item.checks, result.text);
  return {
    ...key,
    ok: true,
    passed: grade.passed,
    refused: grade.refused,
    errorKind: null,
    latencyMs: Math.round(result.latencyMs),
    ttftMs: result.ttftMs === null ? null : Math.round(result.ttftMs),
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    costUsd: costUsd(spec.pricing, result.inputTokens, result.outputTokens),
    servedModel: result.servedModel,
    fingerprint: result.fingerprint,
    output: result.text.slice(0, runConfig.outputStoreLimit),
  };
}

/** Error rows for a pair are replaced when the pair is retried; valid rows are never sent again. */
async function insertSamples(db: Db, rows: SampleRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(samples)
    .values(rows)
    .onConflictDoUpdate({
      target: [samples.runId, samples.itemId, samples.rep],
      set: Object.fromEntries(
        (['ok', 'passed', 'refused', 'errorKind', 'latencyMs', 'ttftMs', 'inputTokens', 'outputTokens', 'costUsd', 'servedModel', 'fingerprint', 'output', 'createdAt'] as const).map((c) => [
          c,
          sql.raw(`excluded.${samples[c].name}`),
        ]),
      ),
    });
}

/**
 * Whether another pass is worth sending after `outcome`. A paid model is never repeated (a second pass
 * spends money the owner did not plan), nor is one stopped on its key or model id, nor one whose provider
 * answered too little of the pass just sent.
 */
export function shouldRepeat(spec: ModelSpec, outcome: RunOutcome): boolean {
  if (spec.paidKey || outcome.stopped !== null || outcome.sent === 0) return false;
  const missing = outcome.planned - outcome.ok;
  if (missing <= 0) return false;
  const gained = outcome.sent - missing;
  return gained / outcome.sent >= runConfig.repeatMinGainShare;
}

/** `runModel`, then up to `runConfig.repeatPasses` further passes while `shouldRepeat` says so. `sent` is the total over the passes. */
export async function runModelPasses(db: Db, input: RunModelInput, sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<RunOutcome> {
  let outcome = await runModel(db, input);
  let sent = outcome.sent;
  for (let pass = 0; pass < runConfig.repeatPasses && shouldRepeat(input.spec, outcome); pass++) {
    await sleep(runConfig.repeatPauseMs);
    outcome = await runModel(db, input);
    sent += outcome.sent;
  }
  return { ...outcome, sent };
}
