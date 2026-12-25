import { eq, sql } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { createDb, type Db } from '@/db/client';
import { monitorPrompts, monitorRuns, monitors } from '@/db/schema';
import type { Complete } from '@/core/providers';
import { monitorRunConfig } from '@/config/monitoring';
import { fakeComplete, HOUR, setupDb, T0 } from './testing';
import { runDueMonitors } from './worker';

const MIN = 60_000;

/** Inserts due monitors directly (the per-user plan limit is not what is under test), one prompt each. */
async function insertMonitors(db: Db, keys: { u1: string; u2: string }, specs: Array<{ id: string; nextRunAt: Date | null; status?: 'active' | 'paused' }>) {
  const created = new Date(T0);
  await db.insert(monitors).values(
    specs.map(({ id, nextRunAt, status = 'active' }, i) => ({
      id,
      userId: i % 2 ? 'u2' : 'u1',
      name: id,
      provider: 'openai',
      apiModel: 'gpt-test',
      keyId: i % 2 ? keys.u2 : keys.u1,
      maxOutputTokens: 64,
      samplesPerPrompt: 2,
      schedule: 'hourly' as const,
      nextRunAt,
      status,
      createdAt: created,
      updatedAt: created,
    })),
  );
  await db.insert(monitorPrompts).values(
    specs.map(({ id }) => ({ id: `${id}-p`, monitorId: id, position: 0, name: 'p', prompt: 'Question 0', checks: [{ type: 'contains', value: 'PASS' }], createdAt: created })),
  );
}

describe('runDueMonitors', async () => {
  const { db, url, key1, key2 } = await setupDb();
  // m6 is not due yet; m7 is paused.
  await insertMonitors(
    db,
    { u1: key1, u2: key2 },
    Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, nextRunAt: new Date(i === 6 ? T0 + 5 * HOUR : T0), status: i === 7 ? 'paused' : 'active' })),
  );

  test('two overlapping workers on separate connections never run the same monitor twice', async () => {
    const other = createDb(url, undefined);
    // Slow calls keep both workers in flight at once.
    const slow: Complete = async (req) => {
      await new Promise((r) => setTimeout(r, 5));
      return fakeComplete(() => 1)(req);
    };
    const now = () => new Date(T0 + 0.25 * HOUR);
    const [a, b] = await Promise.all([
      runDueMonitors(db, { now, complete: slow, limit: 10 }),
      runDueMonitors(other, { now, complete: slow, limit: 10 }),
    ]);

    expect(a.claimed + b.claimed).toBe(6);
    expect(a.complete + b.complete).toBe(6);
    expect([...a.crashed, ...b.crashed]).toEqual([]);
    const runs = await db.select({ monitorId: monitorRuns.monitorId }).from(monitorRuns);
    expect(runs.map((r) => r.monitorId).sort()).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);

    // Each ran monitor is now scheduled for its next slot; a third worker finds nothing due.
    const [m0] = await db.select().from(monitors).where(eq(monitors.id, 'm0'));
    expect(m0.nextRunAt).toEqual(new Date(T0 + HOUR));
    expect((await runDueMonitors(db, { now, complete: slow, limit: 10 })).claimed).toBe(0);
  });

  test('limit caps the claim; a crashed run is reported and the monitor is retried after the lease', async () => {
    const later = T0 + 1.1 * HOUR;
    const limited = await runDueMonitors(db, { now: () => new Date(later), complete: fakeComplete(() => 1), limit: 2 });
    expect(limited.claimed).toBe(2);

    const broken: Complete = async () => {
      throw new Error('adapter bug');
    };
    const crashed = await runDueMonitors(db, { now: () => new Date(later), complete: broken, limit: 10 });
    expect(crashed.claimed).toBe(4);
    expect(crashed.crashed).toHaveLength(4);
    // The log line names the error and where it was thrown, never its message.
    expect(crashed.crashed[0].error).toMatch(/^Error at broken \(.*worker\.test\.ts:\d+:\d+\)$/);

    const retry = await runDueMonitors(db, { now: () => new Date(later + monitorRunConfig.staleRunMs), complete: fakeComplete(() => 1), limit: 10 });
    expect(retry).toMatchObject({ claimed: 4, complete: 4, crashed: [] });
  });
});

describe('runDueMonitors: fairness, deletion and safe logs', async () => {
  const { db, key1, key2 } = await setupDb();
  const keys = { u1: key1, u2: key2 };

  test('claims are first come, first served by due time', async () => {
    const due = [4, 1, 3, 2, 5].map((m, i) => ({ id: `f${i}`, nextRunAt: new Date(T0 + m * MIN) }));
    await insertMonitors(db, keys, due);
    const summary = await runDueMonitors(db, { now: () => new Date(T0 + 10 * MIN), complete: fakeComplete(() => 1), limit: 2 });
    expect(summary.claimed).toBe(2);
    const ran = await db.select({ monitorId: monitorRuns.monitorId }).from(monitorRuns);
    // Due at +1 and +2 minutes.
    expect(ran.map((r) => r.monitorId).sort()).toEqual(['f1', 'f3']);
    await db.delete(monitors);
  });

  test('a monitor deleted while its run is in flight is skipped, not a crash', async () => {
    await insertMonitors(db, keys, [{ id: 'gone', nextRunAt: new Date(T0) }]);
    const deleting: Complete = async (req) => {
      await db.delete(monitors).where(eq(monitors.id, 'gone'));
      return fakeComplete(() => 1)(req);
    };
    const summary = await runDueMonitors(db, { now: () => new Date(T0 + MIN), complete: deleting, limit: 10 });
    expect(summary).toMatchObject({ claimed: 1, skipped: 1, complete: 0, crashed: [] });
  });

  test('a failing insert is logged without its query parameters', async () => {
    await insertMonitors(db, keys, [{ id: 'leaky', nextRunAt: new Date(T0) }]);
    await db.run(sql.raw(`CREATE TRIGGER refuse_samples BEFORE INSERT ON monitor_samples BEGIN SELECT RAISE(ABORT, 'insert refused'); END`));
    const secret: Complete = async (req) => ({ ...(await fakeComplete(() => 1)(req)), text: 'PASS secret-reply-4f9a customer@example.com' });
    const summary = await runDueMonitors(db, { now: () => new Date(T0 + MIN), complete: secret, limit: 10 });
    await db.run(sql.raw('DROP TRIGGER refuse_samples'));

    expect(summary.crashed).toHaveLength(1);
    const line = `crashed ${summary.crashed[0].monitorId}: ${summary.crashed[0].error}`;
    expect(line).toContain('insert refused');
    expect(line).not.toMatch(/secret-reply|customer@example\.com|Failed query|params/);
    const [run] = await db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, 'leaky'));
    expect(run).toMatchObject({ status: 'failed', error: 'The run stopped because of an internal error on our side.' });
  });
});
