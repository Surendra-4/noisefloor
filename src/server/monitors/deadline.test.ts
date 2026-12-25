import { eq } from 'drizzle-orm';
import { expect, test, vi } from 'vitest';
import { monitorSamples } from '@/db/schema';
import type { Complete } from '@/core/providers';
import { runMonitor } from './run';
import { createMonitor } from './service';
import { fakeComplete, monitorInput, setupDb, T0 } from './testing';

vi.mock('@/config/monitoring', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/config/monitoring')>();
  return { ...real, monitorRunConfig: { ...real.monitorRunConfig, deadlineMs: 40 } };
});

test('CPU-bound work inside a run cannot outlast the deadline', async () => {
  const { db, key1 } = await setupDb();
  const { id } = await createMonitor(db, 'u1', monitorInput(key1), new Date(T0));
  // Every call blocks the thread for 15 ms and resolves at once, so no timer can fire while the
  // lanes keep going; all 24 calls would run (360 ms of work) if the loop did not read the clock itself.
  let calls = 0;
  const busy: Complete = async (req) => {
    calls += 1;
    const until = performance.now() + 15;
    while (performance.now() < until);
    return fakeComplete(() => 1)(req);
  };
  const outcome = await runMonitor(db, id, { trigger: 'manual', complete: busy, now: () => new Date(T0) });

  // Counted in calls made, not wall-clock time: a busy machine slows the database writes around the
  // calls, but it cannot make the loop start work after the 40 ms deadline has passed.
  expect(calls * 15).toBeLessThan(200);
  expect(outcome.status).toBe('complete');
  const samples = await db.select().from(monitorSamples).where(eq(monitorSamples.monitorId, id));
  expect(samples).toHaveLength(24);
  const cut = samples.filter((s) => s.errorKind === 'timeout');
  expect(cut.length).toBeGreaterThan(10);
  expect(cut.every((s) => /time limit/.test(s.output ?? ''))).toBe(true);
});
