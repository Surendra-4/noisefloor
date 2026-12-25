import 'server-only';
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorEvents, monitorPrompts, monitorRuns, monitorSamples, monitors } from '@/db/schema';
import { monitorDetectConfig, monitorRunConfig, monitorSensitivity, runConfig } from '@/config/monitoring';
import type { Complete } from '@/core/providers';
import { thresholdsForBudget } from '@/core/stats/cusum';
import { detectStream, type DetectedEvent, type Period, type PeriodState } from '@/core/stats/detector';
import { evaluateChecks, type Check } from '@/core/suite/checks';
import type { CompletionErrorKind } from '@/core/types';
import { decryptKeyForUser } from '@/server/accounts/keys';
import { UserError } from '@/server/accounts/result';
import { mapLimit } from '@/server/pool';
import { consumeRateLimit } from '@/server/rate-limit';
import { notify, type ChangeDetail, type RunFailedDetail, type ServedModelDetail } from './alerts';
import { pruneMonitor } from './retention';
import { nextRunAt } from './schedule';
import { getOwnedMonitor, type MonitorRow } from './service';

const GONE = 'That monitor no longer exists.';
const INTERRUPTED = 'The run was interrupted before it finished.';
const INTERNAL = 'The run stopped because of an internal error on our side.';
const NOT_SENT = 'Not sent: the run reached its time limit.';
const CUT_OFF = 'Stopped: the run reached its time limit.';

export interface RunOptions {
  trigger: 'schedule' | 'manual';
  complete: Complete;
  now: () => Date;
}

export interface RunOutcome {
  runId: string;
  status: 'complete' | 'failed';
  /** Why the run failed, written for the user; null when it completed. */
  error: string | null;
  passRate: number | null;
  state: PeriodState | null;
  anomaly: boolean;
  events: Array<(typeof monitorEvents.$inferSelect)['kind']>;
}

type SampleRow = typeof monitorSamples.$inferInsert;
type EventRow = typeof monitorEvents.$inferSelect;

/**
 * Runs a monitor once: sends every active prompt `samplesPerPrompt` times on the owner's key,
 * grades and stores every sample, runs the change detector over the runs since the baseline
 * reset, records and alerts new events, and schedules the next run. A run that produces no valid
 * sample is `failed` with a readable reason. Throws a UserError when the monitor is gone or
 * already running; any other throw is a bug, and the run is marked failed before it propagates.
 */
export async function runMonitor(db: Db, monitorId: string, { trigger, complete, now }: RunOptions): Promise<RunOutcome> {
  const [monitor] = await db.select().from(monitors).where(eq(monitors.id, monitorId));
  if (!monitor) throw new UserError(GONE);
  const startedAt = now();
  await db
    .update(monitorRuns)
    .set({ status: 'failed', error: INTERRUPTED, finishedAt: startedAt })
    .where(
      and(
        eq(monitorRuns.monitorId, monitorId),
        eq(monitorRuns.status, 'running'),
        lt(monitorRuns.startedAt, new Date(startedAt.getTime() - monitorRunConfig.staleRunMs)),
      ),
    );
  const runId = crypto.randomUUID();
  // The partial unique index allows one running row per monitor, so this insert is the lock.
  const claimed = await db
    .insert(monitorRuns)
    .values({ id: runId, monitorId, trigger, status: 'running', startedAt })
    .onConflictDoNothing()
    .returning({ id: monitorRuns.id });
  if (claimed.length === 0) throw new UserError('A run of this monitor is already in progress.');

  try {
    const outcome = await execute(db, monitor, runId, complete, now);
    const [current] = await db
      .select({ status: monitors.status, schedule: monitors.schedule, createdAt: monitors.createdAt })
      .from(monitors)
      .where(eq(monitors.id, monitorId));
    if (!current) throw new UserError(GONE);
    // Manual runs leave the schedule alone; scheduled ones move to the next slot unless paused meanwhile.
    const reschedule = trigger === 'schedule' && current.status === 'active';
    await db
      .update(monitors)
      .set({ lastRunAt: startedAt, ...(reschedule ? { nextRunAt: nextRunAt(current.schedule, current.createdAt, now()) } : {}) })
      .where(eq(monitors.id, monitorId));
    await pruneMonitor(db, monitorId);
    return outcome;
  } catch (err) {
    // Deleting a monitor cascades to this run, so whatever failed (a foreign key on the samples
    // insert, a missing row) is the deletion, not a bug: the run ends quietly as skipped.
    const [still] = await db.select({ id: monitors.id }).from(monitors).where(eq(monitors.id, monitorId));
    if (!still) throw new UserError(GONE);
    await db
      .update(monitorRuns)
      .set({ status: 'failed', error: INTERNAL, finishedAt: now() })
      .where(and(eq(monitorRuns.id, runId), eq(monitorRuns.status, 'running')));
    throw err;
  }
}

async function execute(db: Db, monitor: MonitorRow, runId: string, complete: Complete, now: () => Date): Promise<RunOutcome> {
  const prompts = await db
    .select()
    .from(monitorPrompts)
    .where(and(eq(monitorPrompts.monitorId, monitor.id), isNull(monitorPrompts.archivedAt)))
    .orderBy(asc(monitorPrompts.position));
  // The plaintext key lives only in this closure for the length of the run.
  const apiKey = await decryptKeyForUser(db, monitor.userId, monitor.keyId);
  const deadline = AbortSignal.timeout(monitorRunConfig.deadlineMs);
  // Grading is synchronous, and a timer cannot fire while it runs, so the clock is also read
  // directly: a lane that finds the deadline passed stops instead of grading or sending more.
  const deadlineAt = performance.now() + monitorRunConfig.deadlineMs;
  const expired = () => deadline.aborted || performance.now() >= deadlineAt;
  // Repeat by repeat, so a run cut off at the deadline loses whole repeats across all prompts rather than every sample of the last prompts.
  const jobs = Array.from({ length: monitor.samplesPerPrompt }, (_, rep) => prompts.map((prompt) => ({ prompt, rep }))).flat();
  const samples: SampleRow[] = [];

  await mapLimit(jobs, monitorRunConfig.concurrency, async ({ prompt, rep }) => {
    // Yield between samples so timers, I/O and the other lanes run between gradings.
    await new Promise((resolve) => setImmediate(resolve));
    const base = { runId, monitorId: monitor.id, promptId: prompt.id, rep, createdAt: now() };
    if (expired()) {
      samples.push({ ...base, ok: false, errorKind: 'timeout', output: NOT_SENT });
      return;
    }
    let result;
    try {
      result = await complete({
        provider: monitor.provider,
        apiModel: monitor.apiModel,
        apiKey,
        system: monitor.system ?? undefined,
        prompt: prompt.prompt,
        maxOutputTokens: monitor.maxOutputTokens,
        timeoutMs: monitorRunConfig.requestTimeoutMs,
        signal: deadline,
      });
    } catch (err) {
      if (!expired()) throw err;
      samples.push({ ...base, ok: false, errorKind: 'timeout', output: CUT_OFF });
      return;
    }
    if (!result.ok) {
      // complete() has already redacted the key from the provider's message.
      samples.push({ ...base, ok: false, errorKind: result.error.kind, latencyMs: Math.round(result.latencyMs), output: result.error.message });
      return;
    }
    if (expired()) {
      samples.push({ ...base, ok: false, errorKind: 'timeout', output: CUT_OFF });
      return;
    }
    // Checks are validated by checksSchema before they are stored.
    const graded = evaluateChecks(prompt.checks as Check[], result.text);
    samples.push({
      ...base,
      ok: true,
      passed: graded.passed,
      refused: graded.refused,
      latencyMs: Math.round(result.latencyMs),
      ttftMs: result.ttftMs === null ? null : Math.round(result.ttftMs),
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      servedModel: result.servedModel,
      output: result.text.slice(0, runConfig.outputStoreLimit),
      checkResults: graded.results,
    });
  });
  await db.insert(monitorSamples).values(samples);

  if (!samples.some((s) => s.ok)) return fail(db, monitor, runId, failureReason(monitor, samples), now);
  return detect(db, monitor, runId, samples, now);
}

/** Why no request succeeded, from the most common error kind. */
function failureReason(monitor: MonitorRow, samples: SampleRow[]): string {
  const byKind = new Map<string, { count: number; message: string }>();
  for (const s of samples) {
    const entry = byKind.get(s.errorKind!) ?? { count: 0, message: s.output! };
    entry.count++;
    byKind.set(s.errorKind!, entry);
  }
  const [kind, { message }] = [...byKind].sort((a, b) => b[1].count - a[1].count)[0];
  const said = ` The provider said: ${message}`;
  const reasons: Record<CompletionErrorKind, string> = {
    auth: `The provider rejected the API key. Check that it is valid, has credit and can use this model, or switch the monitor to another key.${said}`,
    not_found: `The provider does not recognise the model "${monitor.apiModel}". Check the model name.${said}`,
    bad_request: `The provider rejected the request as invalid; check the model name and output token limit.${said}`,
    content_filter: `The provider's content filter blocked every request.${said}`,
    rate_limit: `Every request was rate-limited or over quota.${said}`,
    timeout: message === NOT_SENT || message === CUT_OFF ? 'No request finished within the run time limit.' : `No request finished in time.${said}`,
    overloaded: `The provider was overloaded for every request.${said}`,
    server: `The provider returned a server error for every request.${said}`,
    network: `The provider could not be reached.${said}`,
  };
  return reasons[kind as CompletionErrorKind];
}

/**
 * Marks the run failed and records a run_failed event. Alerts go out only on the first failure
 * after a run that did not fail, and when the streak reaches `failuresBeforePause` and pauses the
 * monitor, so a broken key produces two messages, not one per hour.
 */
async function fail(db: Db, monitor: MonitorRow, runId: string, error: string, now: () => Date): Promise<RunOutcome> {
  await db.update(monitorRuns).set({ status: 'failed', error, finishedAt: now() }).where(eq(monitorRuns.id, runId));
  const [lastComplete] = await db
    .select({ startedAt: monitorRuns.startedAt })
    .from(monitorRuns)
    .where(and(eq(monitorRuns.monitorId, monitor.id), eq(monitorRuns.status, 'complete')))
    .orderBy(desc(monitorRuns.startedAt))
    .limit(1);
  const [{ streak }] = await db
    .select({ streak: count() })
    .from(monitorRuns)
    .where(
      and(eq(monitorRuns.monitorId, monitor.id), eq(monitorRuns.status, 'failed'), gt(monitorRuns.startedAt, lastComplete?.startedAt ?? new Date(0))),
    );
  const paused =
    streak >= monitorRunConfig.failuresBeforePause &&
    (
      await db
        .update(monitors)
        .set({ status: 'paused', nextRunAt: null })
        .where(and(eq(monitors.id, monitor.id), eq(monitors.status, 'active')))
        .returning({ id: monitors.id })
    ).length > 0;
  const detail: RunFailedDetail = { error, consecutiveFailures: streak, paused };
  const [event] = await db
    .insert(monitorEvents)
    .values({ id: crypto.randomUUID(), monitorId: monitor.id, runId, kind: 'run_failed', detail, createdAt: now() })
    .returning();
  if (streak === 1 || paused) await notify(db, monitor.userId, monitor, [event]);
  return { runId, status: 'failed', error, passRate: null, state: null, anomaly: false, events: ['run_failed'] };
}

type RunCounts = NonNullable<(typeof monitorRuns.$inferSelect)['counts']>;

/** A run with too few valid samples is a gap for the detector, not a measurement. */
const toPeriod = (id: string, run: RunCounts | null): Period =>
  run && run.valid > 0 && run.valid >= runConfig.minValidShare * run.planned ? { id, obs: { kind: 'rate', counts: run.items } } : { id, obs: { kind: 'missing' } };

/** The served-model id most samples reported, or null when the provider reports none. */
function modalServedModel(models: Array<string | null | undefined>): string | null {
  const tally = new Map<string, number>();
  for (const m of models) if (m) tally.set(m, (tally.get(m) ?? 0) + 1);
  return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Completes the run: one detector period per completed run since the baseline reset (the most
 * recent `historyRuns` of them, then this one), items = prompt ids, counts over valid samples only.
 */
async function detect(db: Db, monitor: MonitorRow, runId: string, samples: SampleRow[], now: () => Date): Promise<RunOutcome> {
  const current: RunCounts = { planned: samples.length, valid: 0, items: {} };
  for (const s of samples) {
    if (!s.ok) continue;
    const c = (current.items[s.promptId] ??= { n: 0, k: 0 });
    c.n++;
    if (s.passed) c.k++;
    current.valid++;
  }
  const served = modalServedModel(samples.map((s) => (s.ok ? s.servedModel : null)));

  const history = await db
    .select({ id: monitorRuns.id, startedAt: monitorRuns.startedAt, counts: monitorRuns.counts, servedModel: monitorRuns.servedModel })
    .from(monitorRuns)
    .where(
      and(
        eq(monitorRuns.monitorId, monitor.id),
        eq(monitorRuns.status, 'complete'),
        gte(monitorRuns.startedAt, monitor.baselineResetAt ?? new Date(0)),
      ),
    )
    .orderBy(desc(monitorRuns.startedAt))
    .limit(monitorRunConfig.historyRuns);
  history.reverse();

  const { k, watchShare, minBaseline, maxBaseline, periodsPerBudget } = monitorDetectConfig;
  const { h, anomalyZ } = thresholdsForBudget({
    streams: 1,
    periodsPerYear: periodsPerBudget,
    falseAlarmsPerYear: monitorSensitivity[monitor.sensitivity],
    k,
  });
  const detection = detectStream([...history.map((r) => toPeriod(r.id, r.counts)), toPeriod(runId, current)], {
    k,
    h,
    anomalyZ,
    watchShare,
    minBaseline,
    maxBaseline,
  });
  const result = detection.periods.at(-1)!;
  await db
    .update(monitorRuns)
    .set({
      status: 'complete',
      finishedAt: now(),
      counts: current,
      servedModel: served,
      passRate: result.value,
      ciLow: result.low,
      ciHigh: result.high,
      n: result.n,
      baseline: result.baseline,
      z: result.z,
      cusumHi: result.cusumHi,
      cusumLo: result.cusumLo,
      state: result.state,
      anomaly: result.anomaly,
    })
    .where(eq(monitorRuns.id, runId));

  const startedAt = new Map(history.map((r) => [r.id, r.startedAt.getTime()]));
  const createdAt = now();
  const changes = detection.events.filter((e) => e.detectedId === runId);
  const rows: Array<typeof monitorEvents.$inferInsert> = [];
  if (changes.length) {
    const names = await promptNames(db, changes);
    for (const e of changes) {
      const onsetIndex = detection.periods.findIndex((p) => p.id === e.onsetId);
      const detail: ChangeDetail = {
        z: e.z,
        nBefore: e.nBefore,
        nAfter: e.nAfter,
        onsetRunId: e.onsetId,
        onsetAt: startedAt.get(e.onsetId) ?? createdAt.getTime(),
        runsAfter: detection.periods.slice(onsetIndex).filter((p) => p.state !== 'insufficient').length,
        movers: (e.movers ?? []).map((m) => ({ promptId: m.itemId, name: names.get(m.itemId) ?? 'A prompt since edited or removed', before: m.before, after: m.after, delta: m.delta, z: m.z })),
      };
      rows.push({
        id: crypto.randomUUID(),
        monitorId: monitor.id,
        runId,
        kind: e.kind,
        direction: e.direction,
        before: e.before,
        after: e.after,
        delta: e.delta,
        ciLow: e.low,
        ciHigh: e.high,
        pValue: e.pValue,
        detail,
        createdAt,
      });
    }
  }

  const before = history.at(-1)?.servedModel;
  if (served && before && before !== served) {
    const detail: ServedModelDetail = { before, after: served };
    rows.push({ id: crypto.randomUUID(), monitorId: monitor.id, runId, kind: 'served_model', detail, createdAt });
  }

  let events: EventRow[] = [];
  if (rows.length) {
    events = await db.insert(monitorEvents).values(rows).returning();
    await notify(db, monitor.userId, monitor, events);
  }
  return { runId, status: 'complete', error: null, passRate: result.value, state: result.state, anomaly: result.anomaly, events: events.map((e) => e.kind) };
}

/** Names for the prompts an event mentions, archived ones included. */
async function promptNames(db: Db, changes: DetectedEvent[]): Promise<Map<string, string>> {
  const ids = [...new Set(changes.flatMap((e) => (e.movers ?? []).map((m) => m.itemId)))];
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: monitorPrompts.id, name: monitorPrompts.name }).from(monitorPrompts).where(inArray(monitorPrompts.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * A run started by the user, inline, within `monitorRunConfig.manualPerMonitor` and
 * `manualPerUser`; the ownership check comes first so another user's attempts cannot use up this
 * monitor's allowance.
 */
export async function runMonitorNow(
  db: Db,
  userId: string,
  monitorId: string,
  { complete, now }: Omit<RunOptions, 'trigger'>,
): Promise<RunOutcome> {
  await getOwnedMonitor(db, userId, monitorId);
  const at = now().getTime();
  if (!(await consumeRateLimit(db, `monitor-run:monitor:${monitorId}`, monitorRunConfig.manualPerMonitor, at))) {
    throw new UserError('This monitor was run less than a minute ago. Try again shortly.');
  }
  if (!(await consumeRateLimit(db, `monitor-run:user:${userId}`, monitorRunConfig.manualPerUser, at))) {
    throw new UserError(`You can start up to ${monitorRunConfig.manualPerUser.limit} manual runs a day. Scheduled runs continue as normal.`);
  }
  return runMonitor(db, monitorId, { trigger: 'manual', complete, now });
}
