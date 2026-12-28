import { eq } from 'drizzle-orm';
import { afterEach, expect, test, vi } from 'vitest';
import { monitorRunConfig } from '@/config/monitoring';
import { monitorSamples } from '@/db/schema';
import type { Complete } from '@/core/providers';
import { runMonitor } from './run';
import { createMonitor } from './service';
import { fakeComplete, monitorInput, setupDb, T0 } from './testing';

/** One minute on the clock the run reads. The real timer for it never fires in a test this short. */
const DEADLINE_MS = 60_000;
/** How long each call keeps the thread, on that clock. */
const CALL_MS = 15_000;

vi.mock('@/config/monitoring', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/config/monitoring')>();
  // vi.mock is hoisted above the constants, so the number is written out here; the test checks it against DEADLINE_MS.
  return { ...real, monitorRunConfig: { ...real.monitorRunConfig, deadlineMs: 60_000 } };
});

afterEach(() => {
  vi.useRealTimers();
});

test('CPU-bound work inside a run cannot outlast the deadline', async () => {
  const { db, key1 } = await setupDb();
  const { id } = await createMonitor(db, 'u1', monitorInput(key1), new Date(T0));
  // A call that blocks the thread lets no timer fire, so the run's own timer cannot stop it: all 24 calls
  // would run (six minutes of work) if the loop did not read the clock itself. Here only that clock is
  // faked, and each call moves it on by 15 seconds and returns at once, which is what blocking the thread
  // for that long looks like to the run. Real time does not pass, so a slow or busy machine cannot change
  // the count (with a real 15 ms busy loop and a 40 ms deadline, a loaded machine sometimes reached the
  // deadline before the first call).
  expect(monitorRunConfig.deadlineMs).toBe(DEADLINE_MS);
  vi.useFakeTimers({ toFake: ['performance'] });
  let calls = 0;
  const busy: Complete = async (req) => {
    calls += 1;
    vi.advanceTimersByTime(CALL_MS);
    return fakeComplete(() => 1)(req);
  };
  const outcome = await runMonitor(db, id, { trigger: 'manual', complete: busy, now: () => new Date(T0) });

  // No call starts once the deadline has passed: at most the calls that fit, plus the one that crosses it.
  expect(calls).toBeGreaterThan(0);
  expect(calls * CALL_MS).toBeLessThanOrEqual(DEADLINE_MS + CALL_MS);
  expect(outcome.status).toBe('complete');
  const samples = await db.select().from(monitorSamples).where(eq(monitorSamples.monitorId, id));
  expect(samples).toHaveLength(24);
  const cut = samples.filter((s) => s.errorKind === 'timeout');
  expect(cut.length).toBeGreaterThan(10);
  expect(cut.every((s) => /time limit/.test(s.output ?? ''))).toBe(true);
});
