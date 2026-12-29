import { and, desc, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { alertChannels, alertDeliveries, monitorEvents, monitorRuns, monitorSamples, monitors } from '@/db/schema';
import { monitorDetectConfig, monitorRunConfig } from '@/config/monitoring';
import type { Complete } from '@/core/providers';
import { UserError } from '@/server/accounts/result';
import { alertFor } from './alerts';
import { baselineFigure } from '@/components/app/monitor-state';
import { getMonitor, listMonitors } from './queries';
import { runMonitor, runMonitorNow } from './run';
import { createMonitor, deleteMonitor, resetBaseline, setMonitorStatus } from './service';
import { addWebhooks, fakeComplete, HOUR, monitorInput, setupDb, T0, WEBHOOK } from './testing';

/** Webhook bodies received, so tests can read the alert copy. */
const sent: Array<{ url: string; body: { eventId: string; title: string; summary: string; facts: Array<{ label: string; value: string }>; url: string } }> = [];
vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
  sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
  return new Response('ok', { status: 200 });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  sent.length = 0;
});

const at = (h: number) => () => new Date(T0 + h * HOUR);
/** Eight prompts, mostly reliable, like a real small monitor. */
const RATES = [0.99, 0.98, 0.97, 0.96, 0.95, 0.95, 0.9, 0.9];
const rateOf = (prompt: string) => RATES[Number(prompt.split(' ')[1])];

describe('runMonitor', async () => {
  const { db, key1, key2 } = await setupDb();
  await addWebhooks(db, 'u1', 2);

  async function runSeries(id: string, complete: Complete, from: number, count: number) {
    const outcomes = [];
    for (let h = from; h < from + count; h++) outcomes.push(await runMonitor(db, id, { trigger: 'schedule', complete, now: at(h) }));
    return outcomes;
  }
  const eventsOf = (id: string) => db.select().from(monitorEvents).where(eq(monitorEvents.monitorId, id));

  test('stores graded samples and provider errors; errors never count as failures; the key is never stored', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1, { samplesPerPrompt: 2 }), at(0)());
    const keys = new Set<string>();
    const complete: Complete = async (req) => {
      keys.add(req.apiKey);
      if (req.prompt === 'Question 0') {
        return { ok: false, error: { kind: 'rate_limit', message: 'HTTP 429: slow down', httpStatus: 429, retryable: true }, latencyMs: 50.4, attempts: 3 };
      }
      return fakeComplete(() => (req.prompt === 'Question 1' ? 0 : 1))(req);
    };
    const outcome = await runMonitor(db, id, { trigger: 'manual', complete, now: at(1) });
    expect(keys).toEqual(new Set(['sk-test-user-one-0001']));
    expect(outcome).toMatchObject({ status: 'complete', state: 'calibrating', error: null, events: [] });
    // 7 prompts answered x 2 samples, of which prompt 1's two failed: equal-weight rate 6/7.
    expect(outcome.passRate).toBeCloseTo(6 / 7);

    const samples = await db.select().from(monitorSamples).where(eq(monitorSamples.monitorId, id));
    expect(samples).toHaveLength(16);
    const errors = samples.filter((s) => !s.ok);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatchObject({ passed: null, errorKind: 'rate_limit', output: 'HTTP 429: slow down', latencyMs: 50 });
    const failed = samples.filter((s) => s.ok && !s.passed);
    expect(failed).toHaveLength(2);
    expect(failed[0].checkResults).toEqual([{ type: 'contains', passed: false, detail: 'missing "PASS"' }]);
    expect(JSON.stringify(await db.select().from(monitorRuns))).not.toContain('sk-test');
    expect(JSON.stringify(samples)).not.toContain('sk-test');

    const detail = await getMonitor(db, 'u1', id);
    expect(detail?.prompts[0]).toMatchObject({ latest: { n: 0, k: 0 } });
    expect(detail?.prompts[1]).toMatchObject({ latest: { n: 2, k: 0 } });
    expect(detail?.latestSamples?.byPrompt[detail.prompts[1].id][0]).toMatchObject({ ok: true, passed: false, output: 'FAIL' });
    expect(JSON.stringify(detail)).not.toContain('sk-test');
    await deleteMonitor(db, 'u1', id);
  });

  test('a degrading model gives exactly one shift event, alerted once per channel; a steady one gives none', async () => {
    const steady = await createMonitor(db, 'u1', monitorInput(key1, { name: 'Steady' }), at(0)());
    const steadyRuns = await runSeries(steady.id, fakeComplete(rateOf, 7), 1, 150);
    expect(steadyRuns.every((r) => r.status === 'complete')).toBe(true);
    expect(steadyRuns.slice(monitorDetectConfig.minBaseline).every((r) => r.state !== 'calibrating')).toBe(true);
    expect(await eventsOf(steady.id)).toEqual([]);
    await deleteMonitor(db, 'u1', steady.id);

    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    let degraded = false;
    const complete = fakeComplete((p) => (degraded ? rateOf(p) - 0.3 : rateOf(p)), 11);
    await runSeries(id, complete, 1, 20);
    degraded = true;
    const degradedRuns = await runSeries(id, complete, 21, 30);

    // Anomalies may come first (a sharp first run is also a one-run anomaly); exactly one shift.
    const events = await eventsOf(id);
    expect(events.every((e) => e.kind === 'shift' || e.kind === 'anomaly')).toBe(true);
    const shifts = events.filter((e) => e.kind === 'shift');
    expect(shifts).toHaveLength(1);
    const [shift] = shifts;
    expect(shift.direction).toBe('down');
    // Raised within a few runs of the change, with the onset near the first degraded run.
    const detectedAt = degradedRuns.findIndex((r) => r.runId === shift.runId);
    expect(detectedAt).toBeGreaterThanOrEqual(0);
    expect(detectedAt).toBeLessThan(6);
    expect(degradedRuns.slice(0, 3).map((r) => r.runId)).toContain((shift.detail as { onsetRunId: string }).onsetRunId);
    expect(shift.after! - shift.before!).toBeLessThan(-0.15);
    const deliveries = await db.select().from(alertDeliveries).where(eq(alertDeliveries.eventId, shift.id));
    expect(deliveries.map((d) => [d.channelId, d.status]).sort()).toEqual([
      ['u1-ch0', 'sent'],
      ['u1-ch1', 'sent'],
    ]);

    const alert = sent.find((s) => s.body.eventId === shift.id)!.body;
    expect(alert.title).toMatch(/^Pass rate fell from \d+\.\d% to \d+\.\d% on "Support bot prompts"$/);
    expect(alert.summary).toMatch(/Prompts that moved most: "Prompt \d"/);
    expect(alert.url).toMatch(new RegExp(`/monitors/${id}$`));
    expect(alert.facts.map((f) => f.label)).toEqual(['Before', 'After', 'Change', 'Runs compared', 'Model', 'p-value']);

    const [listed] = await listMonitors(db, 'u1', at(51)());
    expect(listed.recentEvent?.kind).toBeDefined();
    const detail = await getMonitor(db, 'u1', id);
    expect(detail?.runs).toHaveLength(50);
    expect(detail?.runs.find((r) => r.state === 'alarm')).toBeDefined();
    await deleteMonitor(db, 'u1', id);
  });

  test('the page counts every run, past the ones its chart lists', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    const row = (h: number, status: 'complete' | 'failed') => ({ id: `${id}-r${h}`, monitorId: id, trigger: 'schedule' as const, status, startedAt: at(h)(), finishedAt: at(h)() });
    await db.insert(monitorRuns).values([...Array.from({ length: 230 }, (_, i) => row(i + 1, 'complete')), row(231, 'failed'), row(232, 'failed')]);
    expect((await getMonitor(db, 'u1', id))!.runTotals).toEqual({ completed: 230, failed: 2, everChanged: false, completedSinceChange: 230 });

    // A one-run anomaly is not a change in behaviour. A shift is, and the count starts again after its run.
    await db.insert(monitorEvents).values([
      { id: `${id}-e1`, monitorId: id, runId: `${id}-r30`, kind: 'anomaly', createdAt: at(30)() },
      { id: `${id}-e2`, monitorId: id, runId: `${id}-r20`, kind: 'shift', direction: 'down', createdAt: at(20)() },
    ]);
    const m = (await getMonitor(db, 'u1', id))!;
    expect(m.runs.length).toBeLessThan(232);
    expect(m.runTotals).toEqual({ completed: 230, failed: 2, everChanged: true, completedSinceChange: 210 });
    await deleteMonitor(db, 'u1', id);
  });

  test('the prompts’ baseline is made of the same runs as the page’s baseline figure, before and after a change', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    let degraded = false;
    const complete = fakeComplete((p) => (degraded ? rateOf(p) - 0.45 : rateOf(p)), 11);
    /** The page's figures after the latest run: its baseline, and the same worked out from the prompt rows. */
    const figures = async () => {
      const m = (await getMonitor(db, 'u1', id))!;
      const counts = m.prompts.map((p) => p.baseline);
      return {
        headline: baselineFigure(m).level,
        stored: m.runs.at(-1)!.baseline,
        before: m.events.find((e) => e.kind === 'shift' && e.runId === m.runs.at(-1)!.id)?.before ?? null,
        fromPrompts: counts.every((c) => c !== null) ? counts.reduce((sum, c) => sum + c!.k / c!.n, 0) / counts.length : null,
        valid: counts.reduce((sum, c) => sum + (c?.n ?? 0), 0),
        runCount: m.baselineRunCount,
        state: m.runs.at(-1)!.state,
        nulls: counts.every((c) => c === null),
      };
    };

    const seen: Array<Awaited<ReturnType<typeof figures>>> = [];
    for (let h = 1; h <= 24; h++) {
      degraded = h > 12;
      await runMonitor(db, id, { trigger: 'schedule', complete, now: at(h) });
      seen.push(await figures());
    }
    for (const f of seen) {
      if (f.headline === null) expect(f.nulls).toBe(true);
      else expect(f.fromPrompts).toBeCloseTo(f.headline, 10);
    }
    // The case that was wrong: once the change is visible, the runs made after it are not the baseline.
    const alarm = seen.findIndex((f) => f.state === 'alarm');
    expect(alarm).toBeGreaterThanOrEqual(12);
    expect(seen[alarm].headline).toBeGreaterThan(0.85);
    // The run that confirmed it is shown against the level its event gives, which the prompts add up to
    // (checked above). The figure stored with the run is lower: a changed run had joined the baseline.
    expect(seen[alarm].headline).toBe(seen[alarm].before);
    expect(seen[alarm].stored).toBeLessThan(seen[alarm].headline!);
    expect(seen[alarm].valid).toBeLessThan(alarm * 8 * 3);
    // A change starts the baseline again from its own runs: fewer than needed, so nothing is compared yet.
    expect(seen[alarm].runCount).toBeLessThan(monitorDetectConfig.minBaseline);
    expect(seen[alarm + 1]).toMatchObject({ state: 'calibrating', headline: null, nulls: true, runCount: seen[alarm].runCount + 1 });

    // After a reset, nothing counts until a run is made, and then only the runs since.
    await resetBaseline(db, 'u1', id, at(24.5)());
    expect(await figures()).toMatchObject({ runCount: 0, nulls: true });
    await runMonitor(db, id, { trigger: 'schedule', complete, now: at(25) });
    expect(await figures()).toMatchObject({ runCount: 1, nulls: true });
    await deleteMonitor(db, 'u1', id);
  });

  test('the list stops showing a change once a baseline reset has accepted it, but still shows a failed run', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    const row = (h: number, status: 'complete' | 'failed') => ({ id: `${id}-r${h}`, monitorId: id, trigger: 'schedule' as const, status, startedAt: at(h)(), finishedAt: at(h)() });
    await db.insert(monitorRuns).values([row(1, 'complete'), row(2, 'complete')]);
    await db.insert(monitorEvents).values({ id: `${id}-e2`, monitorId: id, runId: `${id}-r2`, kind: 'shift', direction: 'down', createdAt: at(2)() });
    const listed = async () => (await listMonitors(db, 'u1', at(10)())).find((m) => m.id === id)!.recentEvent;
    expect(await listed()).toMatchObject({ kind: 'shift', direction: 'down' });
    await resetBaseline(db, 'u1', id, at(3)());
    expect(await listed()).toBeNull();
    // A change flagged by a run made since the reset shows again, and so does a failed run from before it.
    await db.insert(monitorRuns).values(row(4, 'complete'));
    await db.insert(monitorEvents).values({ id: `${id}-e4`, monitorId: id, runId: `${id}-r4`, kind: 'anomaly', direction: 'down', createdAt: at(4)() });
    expect(await listed()).toMatchObject({ kind: 'anomaly' });
    await db.delete(monitorEvents).where(eq(monitorEvents.id, `${id}-e4`));
    await db.insert(monitorEvents).values({ id: `${id}-e1`, monitorId: id, runId: `${id}-r1`, kind: 'run_failed', createdAt: at(1)() });
    expect(await listed()).toMatchObject({ kind: 'run_failed' });
    await deleteMonitor(db, 'u1', id);
  });

  test('a baseline reset drops earlier runs from detection', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    let degraded = false;
    const complete = fakeComplete((p) => (degraded ? rateOf(p) - 0.3 : rateOf(p)), 11);
    await runSeries(id, complete, 1, 20);
    await resetBaseline(db, 'u1', id, at(20.5)());
    degraded = true;
    const after = await runSeries(id, complete, 21, 30);
    expect(after.slice(0, monitorDetectConfig.minBaseline).every((r) => r.state === 'calibrating')).toBe(true);
    expect((await eventsOf(id)).filter((e) => e.kind === 'shift')).toEqual([]);
    await deleteMonitor(db, 'u1', id);
  });

  test(`sample rows are kept for the last ${monitorRunConfig.sampleRetentionRuns} runs, and pruning them cannot change detection`, async () => {
    const a = await createMonitor(db, 'u1', monitorInput(key1, { name: 'A', samplesPerPrompt: 1 }), at(0)());
    const b = await createMonitor(db, 'u1', monitorInput(key1, { name: 'B', samplesPerPrompt: 1 }), at(0)());
    // Same seed: both monitors see identical results.
    const fakeA = fakeComplete(rateOf, 3);
    const fakeB = fakeComplete(rateOf, 3);
    await runSeries(a.id, fakeA, 1, 30);
    await runSeries(b.id, fakeB, 1, 30);

    const kept = await db.selectDistinct({ runId: monitorSamples.runId }).from(monitorSamples).where(eq(monitorSamples.monitorId, a.id));
    const latest = await db.select({ id: monitorRuns.id }).from(monitorRuns).where(eq(monitorRuns.monitorId, a.id)).orderBy(desc(monitorRuns.startedAt)).limit(monitorRunConfig.sampleRetentionRuns);
    expect(kept.map((r) => r.runId).sort()).toEqual(latest.map((r) => r.id).sort());

    // Remove every sample of B: its next run must be judged exactly as A's.
    await db.delete(monitorSamples).where(eq(monitorSamples.monitorId, b.id));
    const [ra] = await runSeries(a.id, fakeA, 31, 1);
    const [rb] = await runSeries(b.id, fakeB, 31, 1);
    const pick = async (runId: string) => {
      const [r] = await db.select({ passRate: monitorRuns.passRate, baseline: monitorRuns.baseline, z: monitorRuns.z, hi: monitorRuns.cusumHi, lo: monitorRuns.cusumLo, state: monitorRuns.state }).from(monitorRuns).where(eq(monitorRuns.id, runId));
      return r;
    };
    expect(await pick(rb.runId)).toEqual(await pick(ra.runId));
    expect((await pick(ra.runId)).z).not.toBeNull();
    // The page's per-prompt baseline counts come from the stored counts too.
    const [da, dbB] = [await getMonitor(db, 'u1', a.id), await getMonitor(db, 'u1', b.id)];
    expect(dbB?.prompts.map((p) => p.baseline)).toEqual(da?.prompts.map((p) => p.baseline));
    await deleteMonitor(db, 'u1', a.id);
    await deleteMonitor(db, 'u1', b.id);
  });

  test('a malformed event fails loudly instead of becoming a plausible alert', () => {
    const event = {
      id: 'e1', monitorId: 'm', runId: 'r', kind: 'shift' as const, direction: 'down' as const,
      before: 0.9, after: 0.6, delta: -0.3, ciLow: -0.4, ciHigh: -0.2, pValue: 0.001,
      detail: { z: -4, nBefore: 100, nAfter: 30, onsetRunId: 'r', onsetAt: T0, runsAfter: 2, movers: [] },
      createdAt: new Date(T0),
    };
    const monitor = { id: 'm', name: 'X', provider: 'openai', apiModel: 'gpt-test' };
    expect(alertFor(event, monitor).title).toBe('Pass rate fell from 90.0% to 60.0% on "X"');
    // Times in alerts read like the site's: "1 Dec 2026, 00:00 UTC".
    expect(alertFor(event, monitor).summary).toContain('started around 1 Dec 2026, 00:00 UTC and');
    expect(() => alertFor({ ...event, before: null }, monitor)).toThrow();
    expect(() => alertFor({ ...event, direction: null }, monitor)).toThrow();
    expect(() => alertFor({ ...event, detail: { ...event.detail, onsetAt: undefined } }, monitor)).toThrow();
    expect(() => alertFor({ ...event, kind: 'run_failed', detail: {} }, monitor)).toThrow();
  });

  test('a new served-model id is an event', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1, 1, 'gpt-a'), now: at(1) });
    const outcome = await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1, 1, 'gpt-b'), now: at(2) });
    expect(outcome.events).toEqual(['served_model']);
    const [event] = await eventsOf(id);
    expect(event.detail).toEqual({ before: 'gpt-a', after: 'gpt-b' });
    expect(sent[0].body.title).toBe('"Support bot prompts" is now answered by gpt-b (was gpt-a)');
    await deleteMonitor(db, 'u1', id);
  });

  test('a channel whose address cannot be decrypted fails alone: the run completes and the other channel gets the alert', async () => {
    await addWebhooks(db, 'u2', 2);
    await db.update(alertChannels).set({ target: 'not an encrypted address' }).where(eq(alertChannels.id, 'u2-ch0'));
    const { id } = await createMonitor(db, 'u2', monitorInput(key2), at(0)());
    await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1, 1, 'gpt-a'), now: at(1) });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const outcome = await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1, 1, 'gpt-b'), now: at(2) });
    const lines = logged.mock.calls.map(([line]) => String(line));
    logged.mockRestore();

    expect(outcome).toMatchObject({ status: 'complete', events: ['served_model'] });
    expect(sent.map((s) => s.url)).toEqual([`${WEBHOOK}/1`]);
    const [event] = await eventsOf(id);
    const deliveries = await db.select().from(alertDeliveries).where(eq(alertDeliveries.eventId, event.id));
    expect(deliveries.map((d) => [d.channelId, d.status, d.error]).sort()).toEqual([
      ['u2-ch0', 'failed', 'The saved address cannot be read. Delete this channel and add it again.'],
      ['u2-ch1', 'sent', null],
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"event":"alert_channel_unreadable"');
    expect(lines[0]).not.toContain('not an encrypted address');
    await deleteMonitor(db, 'u2', id);
  });

  test('failed runs: readable error, alert on the first failure after a good run, pause with an alert after 5 in a row', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    const badKey: Complete = async () => ({
      ok: false,
      error: { kind: 'auth', message: 'HTTP 401 invalid_api_key: Incorrect API key provided: sk-...[redacted]', httpStatus: 401, retryable: false },
      latencyMs: 30,
      attempts: 1,
    });
    const good = fakeComplete(() => 1);
    const run = (complete: Complete, h: number) => runMonitor(db, id, { trigger: 'schedule', complete, now: at(h) });

    const first = await run(badKey, 1);
    expect(first).toMatchObject({ status: 'failed', events: ['run_failed'] });
    expect(first.error).toMatch(/^The provider rejected the API key\..*HTTP 401/);
    expect(sent.map((s) => s.body.title)).toEqual(['A run of "Support bot prompts" failed', 'A run of "Support bot prompts" failed']);

    await run(badKey, 2);
    expect(sent).toHaveLength(2); // second failure in a row: recorded, not alerted
    await run(good, 3);
    await run(badKey, 4); // first failure after a good run: alerted again
    expect(sent).toHaveLength(4);
    for (let h = 5; h <= 8; h++) await run(badKey, h);
    // Failures at hours 4..8 are five in a row: the fifth pauses the monitor and says so.
    expect(sent).toHaveLength(6);
    expect(sent[5].body.title).toBe('"Support bot prompts" was paused after 5 failed runs in a row');
    const [row] = await db.select().from(monitors).where(eq(monitors.id, id));
    expect(row).toMatchObject({ status: 'paused', nextRunAt: null });
    const events = await eventsOf(id);
    expect(events.filter((e) => e.kind === 'run_failed')).toHaveLength(7);
    expect((await db.select().from(alertDeliveries)).filter((d) => events.some((e) => e.id === d.eventId))).toHaveLength(6);
    await deleteMonitor(db, 'u1', id);
  });

  test('stale running rows are failed by the next run; a live one blocks it', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    const start = T0 + 10 * HOUR;
    await db.insert(monitorRuns).values({ id: 'live', monitorId: id, trigger: 'schedule', status: 'running', startedAt: new Date(start - 60_000) });
    await expect(runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1), now: () => new Date(start) })).rejects.toThrow(
      /already in progress/,
    );

    const later = start + monitorRunConfig.staleRunMs;
    const outcome = await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1), now: () => new Date(later) });
    expect(outcome.status).toBe('complete');
    const [stale] = await db.select().from(monitorRuns).where(eq(monitorRuns.id, 'live'));
    expect(stale).toMatchObject({ status: 'failed', error: 'The run was interrupted before it finished.' });
    await deleteMonitor(db, 'u1', id);
  });

  test('a run that throws is marked failed before the error propagates', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0)());
    const broken: Complete = async () => {
      throw new Error('bug');
    };
    await expect(runMonitor(db, id, { trigger: 'manual', complete: broken, now: at(1) })).rejects.toThrow('bug');
    const [run] = await db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, id));
    expect(run).toMatchObject({ status: 'failed', error: 'The run stopped because of an internal error on our side.' });
    await deleteMonitor(db, 'u1', id);
  });

  test('scheduled runs move nextRunAt to the next slot; manual runs leave it alone and are rate-limited', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1, { schedule: 'daily' }), at(0)());
    const read = async () => (await db.select().from(monitors).where(eq(monitors.id, id)))[0];
    await runMonitor(db, id, { trigger: 'schedule', complete: fakeComplete(() => 1), now: at(0.1) });
    expect(await read()).toMatchObject({ lastRunAt: at(0.1)(), nextRunAt: at(24)() });

    await runMonitorNow(db, 'u1', id, { complete: fakeComplete(() => 1), now: at(3) });
    expect(await read()).toMatchObject({ lastRunAt: at(3)(), nextRunAt: at(24)() });
    await expect(runMonitorNow(db, 'u1', id, { complete: fakeComplete(() => 1), now: at(3.001) })).rejects.toThrow(UserError);
    await runMonitorNow(db, 'u1', id, { complete: fakeComplete(() => 1), now: at(3.1) });

    // A scheduled run that finds the monitor paused meanwhile does not reschedule it.
    await setMonitorStatus(db, 'u1', id, 'paused', at(4)());
    await runMonitor(db, id, { trigger: 'schedule', complete: fakeComplete(() => 1), now: at(5) });
    expect(await read()).toMatchObject({ status: 'paused', nextRunAt: null });
    expect(await db.select().from(monitorRuns).where(and(eq(monitorRuns.monitorId, id), eq(monitorRuns.status, 'complete')))).toHaveLength(4);
    await deleteMonitor(db, 'u1', id);
  });
});
