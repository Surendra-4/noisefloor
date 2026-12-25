import 'server-only';
import { and, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitorPrompts, monitors, providerKeys, users } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { PROVIDERS } from '@/core/providers/registry';
import { UserError } from '@/server/accounts/result';
import { isEmailConfigured } from '@/server/email';
import type { MonitorInput } from './input';
import { pruneMonitor } from './retention';

export type MonitorRow = typeof monitors.$inferSelect;

const GONE = 'That monitor no longer exists.';

/** The user's monitor, or a UserError: another user's id reads exactly like a missing one. */
export async function getOwnedMonitor(db: Db, userId: string, monitorId: string): Promise<MonitorRow> {
  const [row] = await db.select().from(monitors).where(and(eq(monitors.id, monitorId), eq(monitors.userId, userId)));
  if (!row) throw new UserError(GONE);
  return row;
}

async function assertKey(db: Db, userId: string, input: MonitorInput): Promise<void> {
  const [key] = await db
    .select({ provider: providerKeys.provider })
    .from(providerKeys)
    .where(and(eq(providerKeys.id, input.keyId), eq(providerKeys.userId, userId)));
  if (!key) throw new UserError('Choose one of your saved API keys.');
  if (key.provider !== input.provider) {
    throw new UserError(`That key is for ${PROVIDERS[key.provider]?.label ?? key.provider}, not ${PROVIDERS[input.provider].label}.`);
  }
}

const promptRow = (monitorId: string, p: MonitorInput['prompts'][number], position: number, now: Date) => ({
  id: crypto.randomUUID(),
  monitorId,
  position,
  name: p.name,
  prompt: p.prompt,
  checks: p.checks,
  createdAt: now,
});

const firstRunAt = (schedule: MonitorInput['schedule'], now: Date) => (schedule === 'manual' ? null : now);

export async function createMonitor(db: Db, userId: string, input: MonitorInput, now = new Date()): Promise<{ id: string }> {
  if (isEmailConfigured()) {
    const [user] = await db.select({ verifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
    if (!user?.verifiedAt) throw new UserError('Confirm your email address before creating a monitor, so alerts can reach you.');
  }
  await assertKey(db, userId, input);

  const { prompts, ...config } = input;
  const row: typeof monitors.$inferInsert = {
    id: crypto.randomUUID(),
    userId,
    ...config,
    status: 'active',
    // A scheduled monitor's first run is due at once, so the user sees results soon after saving.
    nextRunAt: firstRunAt(config.schedule, now),
    lastRunAt: null,
    baselineResetAt: null,
    createdAt: now,
    updatedAt: now,
  };
  // INSERT … SELECT … WHERE count < limit: the plan limit holds even for parallel requests, because
  // the count and the insert are one statement. Drizzle inserts every column in table order.
  const values = Object.entries(getTableColumns(monitors)).map(([key, column]) => {
    const value = row[key as keyof typeof row];
    return value === null || value === undefined ? sql`null` : sql`${sql.param(value, column)}`;
  });
  const inserted = await db
    .insert(monitors)
    .select(sql`select ${sql.join(values, sql`, `)} where (select count(*) from ${monitors} where ${monitors.userId} = ${userId}) < ${planLimits.monitors}`)
    .returning({ id: monitors.id });
  if (inserted.length === 0) throw new UserError(`You can have up to ${planLimits.monitors} monitors. Delete one first.`);
  try {
    await db.insert(monitorPrompts).values(prompts.map((p, i) => promptRow(row.id, p, i, now)));
  } catch (err) {
    // Never leave a monitor without prompts behind.
    await db.delete(monitors).where(eq(monitors.id, row.id));
    throw err;
  }
  return { id: row.id };
}

/**
 * Saves a monitor's configuration. Prompt rows are immutable: a prompt whose text or checks
 * changed is archived and replaced by a new row; a rename or a move is edited in place; a prompt
 * left out of `input.prompts` is archived. Changing what the model is asked or how (provider,
 * model, system prompt, output cap) resets the baseline, because earlier runs measured something else.
 */
export async function updateMonitor(db: Db, userId: string, monitorId: string, input: MonitorInput, now = new Date()): Promise<void> {
  const current = await getOwnedMonitor(db, userId, monitorId);
  await assertKey(db, userId, input);
  const active = await db
    .select()
    .from(monitorPrompts)
    .where(and(eq(monitorPrompts.monitorId, monitorId), isNull(monitorPrompts.archivedAt)));
  const byId = new Map(active.map((p) => [p.id, p]));

  const { prompts, ...config } = input;
  const writes = [];
  const kept = new Set<string>();
  for (const [position, p] of prompts.entries()) {
    const existing = p.id === undefined ? undefined : byId.get(p.id);
    if (p.id !== undefined && !existing) throw new UserError('A prompt was changed elsewhere. Reload the page and try again.');
    if (existing && existing.prompt === p.prompt && JSON.stringify(existing.checks) === JSON.stringify(p.checks)) {
      kept.add(existing.id);
      if (existing.name !== p.name || existing.position !== position) {
        writes.push(db.update(monitorPrompts).set({ name: p.name, position }).where(eq(monitorPrompts.id, existing.id)));
      }
    } else {
      writes.push(db.insert(monitorPrompts).values(promptRow(monitorId, p, position, now)));
    }
  }
  for (const p of active) {
    if (!kept.has(p.id)) writes.push(db.update(monitorPrompts).set({ archivedAt: now }).where(eq(monitorPrompts.id, p.id)));
  }

  const reset =
    config.provider !== current.provider ||
    config.apiModel !== current.apiModel ||
    config.system !== current.system ||
    config.maxOutputTokens !== current.maxOutputTokens;
  const rescheduled = config.schedule !== current.schedule && current.status === 'active';
  await db.batch([
    db
      .update(monitors)
      .set({
        ...config,
        updatedAt: now,
        ...(reset ? { baselineResetAt: now } : {}),
        ...(rescheduled ? { nextRunAt: firstRunAt(config.schedule, now) } : {}),
      })
      .where(eq(monitors.id, monitorId)),
    ...writes,
  ]);
  // A replaced prompt that never ran is referenced by nothing and can go now.
  await pruneMonitor(db, monitorId);
}

export async function deleteMonitor(db: Db, userId: string, monitorId: string): Promise<void> {
  const deleted = await db
    .delete(monitors)
    .where(and(eq(monitors.id, monitorId), eq(monitors.userId, userId)))
    .returning({ id: monitors.id });
  if (deleted.length === 0) throw new UserError(GONE);
}

/** Pausing stops scheduled runs; resuming makes a scheduled monitor due at once. */
export async function setMonitorStatus(db: Db, userId: string, monitorId: string, status: 'active' | 'paused', now = new Date()): Promise<void> {
  const current = await getOwnedMonitor(db, userId, monitorId);
  await db
    .update(monitors)
    .set({ status, nextRunAt: status === 'active' ? firstRunAt(current.schedule, now) : null, updatedAt: now })
    .where(eq(monitors.id, monitorId));
}

/** Accepts the model's current behaviour as normal: later runs are compared only with each other. */
export async function resetBaseline(db: Db, userId: string, monitorId: string, now = new Date()): Promise<void> {
  const updated = await db
    .update(monitors)
    .set({ baselineResetAt: now, updatedAt: now })
    .where(and(eq(monitors.id, monitorId), eq(monitors.userId, userId)))
    .returning({ id: monitors.id });
  if (updated.length === 0) throw new UserError(GONE);
}
