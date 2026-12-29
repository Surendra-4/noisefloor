import 'server-only';
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorEvents, monitorPrompts, monitorRuns, monitorSamples, monitors, providerKeys } from '@/db/schema';
import { monitorRunConfig } from '@/config/monitoring';
import { readingSince } from '@/components/app/monitor-state';
import { PROVIDERS } from '@/core/providers/registry';
import type { PeriodState } from '@/core/stats/detector';
import type { Check, CheckResult } from '@/core/suite/checks';
import { failedDeliveries, type FailedDelivery } from '@/server/alerts/failures';
import { completedRuns, monitorBaseline } from './detection';

/*
 * Read shapes for the monitor pages. Plain serialisable data: every timestamp is epoch milliseconds.
 * Another user's monitor id reads exactly like a missing one.
 */

/** Runs shown on a monitor's chart. */
const SERIES_RUNS = 200;
const EVENTS_SHOWN = 50;
/** How long an event keeps a monitor flagged in the list. */
const RECENT_EVENT_MS = 7 * 24 * 3_600_000;

type EventKind = (typeof monitorEvents.$inferSelect)['kind'];

export interface RunPoint {
  id: string;
  trigger: 'schedule' | 'manual';
  status: 'running' | 'complete' | 'failed';
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
  /** Pass rate over valid samples, with its 95% interval; null unless complete. */
  passRate: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  /** Valid samples behind the pass rate. */
  n: number | null;
  /** Baseline pass rate the run was compared with; null while calibrating. */
  baseline: number | null;
  z: number | null;
  state: PeriodState | null;
  anomaly: boolean;
}

export interface MonitorSummary {
  id: string;
  name: string;
  provider: string;
  providerLabel: string;
  apiModel: string;
  schedule: 'hourly' | 'daily' | 'manual';
  sensitivity: 'low' | 'medium' | 'high';
  status: 'active' | 'paused';
  samplesPerPrompt: number;
  promptCount: number;
  lastRunAt: number | null;
  nextRunAt: number | null;
  latestRun: RunPoint | null;
  /** Newest event of the last 7 days, if any. A change flagged by a run from before the last baseline reset does not count: the reset accepted it. */
  recentEvent: { kind: EventKind; direction: 'up' | 'down' | null; createdAt: number } | null;
}

export interface MonitorEvent {
  id: string;
  runId: string;
  kind: EventKind;
  direction: 'up' | 'down' | null;
  before: number | null;
  after: number | null;
  delta: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  pValue: number | null;
  /** ChangeDetail, ServedModelDetail or RunFailedDetail (./alerts), by kind. */
  detail: Record<string, unknown> | null;
  createdAt: number;
  /** The channels this event's alert did not reach. */
  failedDeliveries: FailedDelivery[];
}

export interface SampleView {
  rep: number;
  ok: boolean;
  /** Null when the call errored. */
  passed: boolean | null;
  refused: boolean | null;
  errorKind: string | null;
  /** The reply (truncated), or the provider's error message when `ok` is false. */
  output: string | null;
  checkResults: CheckResult[] | null;
  latencyMs: number | null;
  ttftMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  servedModel: string | null;
}

export interface PromptView {
  id: string;
  position: number;
  name: string;
  prompt: string;
  checks: Check[];
  /** Valid samples (n) and passes (k) in the latest finished run; null if the prompt was not in it. */
  latest: { n: number; k: number } | null;
  /**
   * The same over the baseline: the runs the latest reading was compared with, so the prompts add up
   * to its baseline figure. Null when it was compared with none (calibrating, or a reset since).
   */
  baseline: { n: number; k: number } | null;
}

export interface MonitorDetail extends Omit<MonitorSummary, 'latestRun' | 'recentEvent' | 'promptCount'> {
  keyId: string;
  keyLabel: string;
  keyLast4: string;
  system: string | null;
  maxOutputTokens: number;
  baselineResetAt: number | null;
  /** Runs in the baseline the next run will be compared with; while calibrating, how far it has got. */
  baselineRunCount: number;
  /** Counted over every run and event of the monitor, not only the recent ones in `runs` and `events`. */
  runTotals: {
    completed: number;
    failed: number;
    /** Whether a change in behaviour (a shift, or a different model answering) was ever flagged. */
    everChanged: boolean;
    /** Completed runs started after the run that flagged the newest such change; all of them when there is none. */
    completedSinceChange: number;
  };
  createdAt: number;
  updatedAt: number;
  /** Active prompts in display order. */
  prompts: PromptView[];
  /** The most recent runs, oldest first. */
  runs: RunPoint[];
  /** Newest first. */
  events: MonitorEvent[];
  /** Every sample of the latest finished run, by prompt id. */
  latestSamples: { runId: string; byPrompt: Record<string, SampleView[]> } | null;
}

const ms = (d: Date | null) => (d === null ? null : d.getTime());

const runPoint = (r: typeof monitorRuns.$inferSelect): RunPoint => ({
  id: r.id,
  trigger: r.trigger,
  status: r.status,
  error: r.error,
  startedAt: r.startedAt.getTime(),
  finishedAt: ms(r.finishedAt),
  passRate: r.passRate,
  ciLow: r.ciLow,
  ciHigh: r.ciHigh,
  n: r.n,
  baseline: r.baseline,
  z: r.z,
  state: r.state,
  anomaly: r.anomaly ?? false,
});

const config = (m: typeof monitors.$inferSelect) => ({
  id: m.id,
  name: m.name,
  provider: m.provider,
  providerLabel: PROVIDERS[m.provider]?.label ?? m.provider,
  apiModel: m.apiModel,
  schedule: m.schedule,
  sensitivity: m.sensitivity,
  status: m.status,
  samplesPerPrompt: m.samplesPerPrompt,
  lastRunAt: ms(m.lastRunAt),
  nextRunAt: ms(m.nextRunAt),
});

export async function listMonitors(db: Db, userId: string, now = new Date()): Promise<MonitorSummary[]> {
  const rows = await db.select().from(monitors).where(eq(monitors.userId, userId)).orderBy(asc(monitors.createdAt));
  // A user has at most planLimits.monitors monitors, so a few small queries each is cheap.
  return Promise.all(
    rows.map(async (m) => {
      const [[latest], [{ prompts }], [event]] = await Promise.all([
        db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, m.id)).orderBy(desc(monitorRuns.startedAt)).limit(1),
        db
          .select({ prompts: count() })
          .from(monitorPrompts)
          .where(and(eq(monitorPrompts.monitorId, m.id), isNull(monitorPrompts.archivedAt))),
        db
          .select({ kind: monitorEvents.kind, direction: monitorEvents.direction, createdAt: monitorEvents.createdAt })
          .from(monitorEvents)
          .innerJoin(monitorRuns, eq(monitorRuns.id, monitorEvents.runId))
          .where(
            and(
              eq(monitorEvents.monitorId, m.id),
              gte(monitorEvents.createdAt, new Date(now.getTime() - RECENT_EVENT_MS)),
              // A failed run is news whatever the baseline; a change is not once a reset has accepted it.
              or(eq(monitorEvents.kind, 'run_failed'), gte(monitorRuns.startedAt, m.baselineResetAt ?? new Date(0))),
            ),
          )
          .orderBy(desc(monitorEvents.createdAt))
          .limit(1),
      ]);
      return {
        ...config(m),
        promptCount: prompts,
        latestRun: latest ? runPoint(latest) : null,
        recentEvent: event ? { ...event, createdAt: event.createdAt.getTime() } : null,
      };
    }),
  );
}

/** Adds `n` valid samples and `k` passes to a prompt's tally. */
function tally(into: Map<string, { n: number; k: number }>, promptId: string, n: number, k: number) {
  const t = into.get(promptId) ?? { n: 0, k: 0 };
  t.n += n;
  t.k += k;
  into.set(promptId, t);
}

/** A monitor's run counts, from the database: the page's lists stop at the most recent runs and events. */
async function runTotals(db: Db, monitorId: string): Promise<MonitorDetail['runTotals']> {
  const [byStatus, [change]] = await Promise.all([
    db.select({ status: monitorRuns.status, runs: count() }).from(monitorRuns).where(eq(monitorRuns.monitorId, monitorId)).groupBy(monitorRuns.status),
    db
      .select({ runStartedAt: monitorRuns.startedAt })
      .from(monitorEvents)
      .innerJoin(monitorRuns, eq(monitorRuns.id, monitorEvents.runId))
      .where(and(eq(monitorEvents.monitorId, monitorId), inArray(monitorEvents.kind, ['shift', 'served_model'])))
      .orderBy(desc(monitorEvents.createdAt))
      .limit(1),
  ]);
  const runs = (status: 'complete' | 'failed') => byStatus.find((s) => s.status === status)?.runs ?? 0;
  const completed = runs('complete');
  if (!change) return { completed, failed: runs('failed'), everChanged: false, completedSinceChange: completed };
  const [since] = await db
    .select({ runs: count() })
    .from(monitorRuns)
    .where(and(eq(monitorRuns.monitorId, monitorId), eq(monitorRuns.status, 'complete'), gt(monitorRuns.startedAt, change.runStartedAt)));
  return { completed, failed: runs('failed'), everChanged: true, completedSinceChange: since.runs };
}

export async function getMonitor(db: Db, userId: string, monitorId: string): Promise<MonitorDetail | null> {
  const [row] = await db
    .select({ monitor: monitors, keyLabel: providerKeys.label, keyLast4: providerKeys.last4 })
    .from(monitors)
    .innerJoin(providerKeys, eq(providerKeys.id, monitors.keyId))
    .where(and(eq(monitors.id, monitorId), eq(monitors.userId, userId)));
  if (!row) return null;
  const m = row.monitor;

  const [prompts, recentRuns, events, [latest]] = await Promise.all([
    db
      .select()
      .from(monitorPrompts)
      .where(and(eq(monitorPrompts.monitorId, m.id), isNull(monitorPrompts.archivedAt)))
      .orderBy(asc(monitorPrompts.position)),
    db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, m.id)).orderBy(desc(monitorRuns.startedAt)).limit(SERIES_RUNS),
    db.select().from(monitorEvents).where(eq(monitorEvents.monitorId, m.id)).orderBy(desc(monitorEvents.createdAt)).limit(EVENTS_SHOWN),
    db
      .select({ id: monitorRuns.id })
      .from(monitorRuns)
      .where(and(eq(monitorRuns.monitorId, m.id), ne(monitorRuns.status, 'running')))
      .orderBy(desc(monitorRuns.startedAt))
      .limit(1),
  ]);

  const points = recentRuns.reverse().map(runPoint);
  const resetAt = ms(m.baselineResetAt);
  // Baseline counts come from the per-run counts, which outlive pruned sample rows. One run more than
  // the detector reads: the latest reading was judged against the runs before it.
  const [history, undelivered, totals] = await Promise.all([
    completedRuns(db, m, monitorRunConfig.historyRuns + 1),
    failedDeliveries(db, events.map((e) => e.id)),
    runTotals(db, m.id),
  ]);
  const baseline = monitorBaseline(m.sensitivity, history, readingSince(points, resetAt));
  const samples = latest ? await db.select().from(monitorSamples).where(eq(monitorSamples.runId, latest.id)).orderBy(asc(monitorSamples.rep)) : [];
  const latestCounts = new Map<string, { n: number; k: number }>();
  for (const s of samples) tally(latestCounts, s.promptId, s.ok ? 1 : 0, s.passed ? 1 : 0);

  const byPrompt: Record<string, SampleView[]> = {};
  for (const s of samples) {
    (byPrompt[s.promptId] ??= []).push({
      rep: s.rep,
      ok: s.ok,
      passed: s.passed,
      refused: s.refused,
      errorKind: s.errorKind,
      output: s.output,
      checkResults: s.checkResults as CheckResult[] | null,
      latencyMs: s.latencyMs,
      ttftMs: s.ttftMs,
      inputTokens: s.inputTokens,
      outputTokens: s.outputTokens,
      servedModel: s.servedModel,
    });
  }

  return {
    ...config(m),
    keyId: m.keyId,
    keyLabel: row.keyLabel,
    keyLast4: row.keyLast4,
    system: m.system,
    maxOutputTokens: m.maxOutputTokens,
    baselineResetAt: resetAt,
    baselineRunCount: baseline.runCount,
    runTotals: totals,
    createdAt: m.createdAt.getTime(),
    updatedAt: m.updatedAt.getTime(),
    prompts: prompts.map((p) => ({
      id: p.id,
      position: p.position,
      name: p.name,
      prompt: p.prompt,
      checks: p.checks as Check[],
      latest: latestCounts.get(p.id) ?? null,
      baseline: baseline.comparedWith?.get(p.id) ?? null,
    })),
    runs: points,
    events: events.map((e) => ({
      id: e.id,
      runId: e.runId,
      kind: e.kind,
      direction: e.direction,
      before: e.before,
      after: e.after,
      delta: e.delta,
      ciLow: e.ciLow,
      ciHigh: e.ciHigh,
      pValue: e.pValue,
      detail: e.detail,
      createdAt: e.createdAt.getTime(),
      failedDeliveries: undelivered.get(e.id) ?? [],
    })),
    latestSamples: latest ? { runId: latest.id, byPrompt } : null,
  };
}
