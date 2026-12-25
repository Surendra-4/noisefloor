import 'server-only';
import { and, desc, eq, inArray, isNotNull, lt, ne, notInArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorPrompts, monitorRuns, monitorSamples } from '@/db/schema';
import { monitorRunConfig } from '@/config/monitoring';

/**
 * Bounds what a monitor stores. Sample rows are kept for the latest `sampleRetentionRuns`
 * finished runs only; the detector reads the per-run counts on `monitor_runs`, never samples, so
 * this cannot change detection. An archived prompt goes once no kept sample refers to it; events
 * keep their own copy of prompt names.
 */
export async function pruneMonitor(db: Db, monitorId: string): Promise<void> {
  const finished = and(eq(monitorRuns.monitorId, monitorId), ne(monitorRuns.status, 'running'));
  const [oldestKept] = await db
    .select({ startedAt: monitorRuns.startedAt })
    .from(monitorRuns)
    .where(finished)
    .orderBy(desc(monitorRuns.startedAt))
    .limit(1)
    .offset(monitorRunConfig.sampleRetentionRuns - 1);
  if (oldestKept) {
    const expired = db.select({ id: monitorRuns.id }).from(monitorRuns).where(and(finished, lt(monitorRuns.startedAt, oldestKept.startedAt)));
    await db.delete(monitorSamples).where(inArray(monitorSamples.runId, expired));
  }
  const referenced = db.selectDistinct({ id: monitorSamples.promptId }).from(monitorSamples).where(eq(monitorSamples.monitorId, monitorId));
  await db
    .delete(monitorPrompts)
    .where(and(eq(monitorPrompts.monitorId, monitorId), isNotNull(monitorPrompts.archivedAt), notInArray(monitorPrompts.id, referenced)));
}
