import 'server-only';
import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorRunConfig } from '@/config/monitoring';
import { monitors } from '@/db/schema';
import type { Complete } from '@/core/providers';
import { UserError } from '@/server/accounts/result';
import { mapLimit } from '@/server/pool';
import { safeErrorSummary } from '@/server/safe-error';
import { runMonitor } from './run';

export interface WorkerSummary {
  claimed: number;
  complete: number;
  failed: number;
  /** Claimed but not run: deleted meanwhile, or a manual run was already in progress. */
  skipped: number;
  events: number;
  /** Runs that threw: a bug or a misconfigured server, never a provider problem. `error` is safe to log (see `safeErrorSummary`). */
  crashed: Array<{ monitorId: string; error: string }>;
}

/**
 * Runs every due active monitor, up to `limit`. Claiming is one UPDATE that moves `nextRunAt` a
 * lease into the future, so of two overlapping workers only one gets each monitor. A finished
 * run sets the real next slot; if the worker dies, the monitor becomes due again when the lease
 * ends, which is also when its abandoned run counts as stale.
 */
export async function runDueMonitors(
  db: Db,
  { now, complete, limit }: { now: () => Date; complete: Complete; limit: number },
): Promise<WorkerSummary> {
  const at = now();
  const due = and(eq(monitors.status, 'active'), lte(monitors.nextRunAt, at));
  const claimed = await db
    .update(monitors)
    .set({ nextRunAt: new Date(at.getTime() + monitorRunConfig.staleRunMs) })
    .where(and(due, inArray(monitors.id, db.select({ id: monitors.id }).from(monitors).where(due).orderBy(asc(monitors.nextRunAt)).limit(limit))))
    .returning({ id: monitors.id });

  const summary: WorkerSummary = { claimed: claimed.length, complete: 0, failed: 0, skipped: 0, events: 0, crashed: [] };
  await mapLimit(claimed, monitorRunConfig.workerConcurrency, async ({ id }) => {
    try {
      const outcome = await runMonitor(db, id, { trigger: 'schedule', complete, now });
      summary[outcome.status]++;
      summary.events += outcome.events.length;
    } catch (err) {
      if (err instanceof UserError) summary.skipped++;
      else summary.crashed.push({ monitorId: id, error: safeErrorSummary(err) });
    }
  });
  return summary;
}
