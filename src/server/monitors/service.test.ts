import { and, eq, isNull } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { monitorPrompts, monitorRuns, monitors, users } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { UserError } from '@/server/accounts/result';
import { addProviderKey } from '@/server/accounts/keys';
import { monitorInputSchema } from './input';
import { getMonitor, listMonitors } from './queries';
import { runMonitor, runMonitorNow } from './run';
import { createMonitor, deleteMonitor, resetBaseline, setMonitorStatus, updateMonitor } from './service';
import { fakeComplete, monitorInput, setupDb, T0 } from './testing';

const at = (h: number) => new Date(T0 + h * 3_600_000);

describe('monitor services', async () => {
  const { db, key1, key2 } = await setupDb();

  test('validation: limits and readable errors come from the input schema', () => {
    const ok = monitorInputSchema.safeParse({ ...monitorInput(key1), maxOutputTokens: '512', samplesPerPrompt: '2', system: '  ' });
    expect(ok.success && ok.data).toMatchObject({ maxOutputTokens: 512, samplesPerPrompt: 2, system: null });

    const bad = monitorInputSchema.safeParse({
      ...monitorInput(key1),
      provider: 'acme',
      samplesPerPrompt: planLimits.maxSamplesPerPrompt + 1,
      maxOutputTokens: planLimits.maxOutputTokens + 1,
      prompts: [{ name: 'p', prompt: 'x', checks: [{ type: 'regex', pattern: '(a+)+' }] }],
    });
    expect(bad.success).toBe(false);
    const paths = Object.fromEntries(bad.error!.issues.map((i) => [i.path.join('.'), i.message]));
    expect(paths.provider).toBe('Choose a supported provider.');
    expect(paths.samplesPerPrompt).toMatch(/limit is 5/);
    expect(paths.maxOutputTokens).toMatch(/limit is 2048/);
    expect(paths['prompts.0.checks.0.pattern']).toMatch(/Nested quantifiers/);

    const tooMany = monitorInput(key1).prompts[0];
    expect(monitorInputSchema.safeParse({ ...monitorInput(key1), prompts: Array(planLimits.promptsPerMonitor + 1).fill(tooMany) }).success).toBe(false);
    expect(monitorInputSchema.safeParse({ ...monitorInput(key1), prompts: [] }).success).toBe(false);
    expect(monitorInputSchema.safeParse({ ...monitorInput(key1), prompts: [{ ...tooMany, checks: [] }] }).success).toBe(false);
    // The simulated provider is offered only with ALLOW_MOCK_PROVIDER=1, which the test run does not set.
    expect(monitorInputSchema.safeParse({ ...monitorInput(key1), provider: 'mock' }).success).toBe(false);
  });

  test('create: key must be the user’s own and match the provider; plan limit on monitors', async () => {
    await expect(createMonitor(db, 'u1', monitorInput(key2))).rejects.toThrow(/saved API keys/);
    await expect(createMonitor(db, 'u1', monitorInput(key1, { provider: 'anthropic' }))).rejects.toThrow(/for OpenAI, not Anthropic/);

    const now = at(0);
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), now);
    const [row] = await db.select().from(monitors).where(eq(monitors.id, id));
    expect(row).toMatchObject({ userId: 'u1', status: 'active', schedule: 'hourly', nextRunAt: now, baselineResetAt: null });
    const prompts = await db.select().from(monitorPrompts).where(eq(monitorPrompts.monitorId, id));
    expect(prompts.map((p) => p.position).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

    const manual = await createMonitor(db, 'u1', monitorInput(key1, { schedule: 'manual' }));
    expect((await db.select().from(monitors).where(eq(monitors.id, manual.id)))[0].nextRunAt).toBeNull();
    for (let i = 2; i < planLimits.monitors; i++) await createMonitor(db, 'u1', monitorInput(key1));
    await expect(createMonitor(db, 'u1', monitorInput(key1))).rejects.toThrow(`up to ${planLimits.monitors} monitors`);
    for (const m of await listMonitors(db, 'u1')) await deleteMonitor(db, 'u1', m.id);
  });

  test('with email set up, creating a monitor needs a confirmed address', async () => {
    await db.insert(users).values({ id: 'u3', email: 'c@example.com', passwordHash: 'x', createdAt: at(0) });
    const k3 = await addProviderKey(db, 'u3', { provider: 'openai', label: '', key: 'sk-test-user-three-0003' });
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'alerts@example.com';
    try {
      await expect(createMonitor(db, 'u3', monitorInput(k3.id))).rejects.toThrow(/Confirm your email address/);
      const { id } = await createMonitor(db, 'u1', monitorInput(key1));
      await deleteMonitor(db, 'u1', id);
    } finally {
      delete process.env.RESEND_API_KEY;
      delete process.env.EMAIL_FROM;
    }
    // Without email there is nothing to confirm.
    const { id } = await createMonitor(db, 'u3', monitorInput(k3.id));
    await deleteMonitor(db, 'u3', id);
  });

  test('the plan limit holds for parallel creates', async () => {
    const results = await Promise.allSettled(Array.from({ length: planLimits.monitors + 4 }, () => createMonitor(db, 'u2', monitorInput(key2))));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(planLimits.monitors);
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused.every((r) => r.reason instanceof UserError && /up to 3 monitors/.test(r.reason.message))).toBe(true);
    const rows = await db.select().from(monitors).where(eq(monitors.userId, 'u2'));
    expect(rows).toHaveLength(planLimits.monitors);
    // Every created monitor got its prompts.
    for (const m of rows) expect(await db.select().from(monitorPrompts).where(eq(monitorPrompts.monitorId, m.id))).toHaveLength(8);
    for (const m of rows) await deleteMonitor(db, 'u2', m.id);
  });

  test('prompt edits: text or checks archive and replace; rename and reorder edit in place', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1, { prompts: monitorInput(key1).prompts.slice(0, 3) }));
    // One run, so the old rows have samples referring to them and are kept when archived.
    await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1), now: () => at(1) });
    const before = await db.select().from(monitorPrompts).where(eq(monitorPrompts.monitorId, id)).orderBy(monitorPrompts.position);
    const [p0, p1, p2] = before;
    const edit = { prompt: p0.prompt, checks: [{ type: 'contains' as const, value: 'PASS' }] };

    await updateMonitor(db, 'u1', id, {
      ...monitorInput(key1),
      prompts: [
        { id: p1.id, name: 'Renamed', ...edit, prompt: p1.prompt }, // renamed and moved to the top
        { id: p0.id, name: p0.name, ...edit, prompt: 'New wording' }, // text changed
        { id: p2.id, name: p2.name, prompt: p2.prompt, checks: [{ type: 'not_refusal' }] }, // checks changed
        { name: 'Brand new', prompt: 'Another', checks: [{ type: 'json_valid' }] },
      ],
    });

    const all = await db.select().from(monitorPrompts).where(eq(monitorPrompts.monitorId, id));
    const active = all.filter((p) => p.archivedAt === null).sort((a, b) => a.position - b.position);
    expect(active.map((p) => p.name)).toEqual(['Renamed', p0.name, p2.name, 'Brand new']);
    expect(active[0].id).toBe(p1.id);
    expect(active[1].id).not.toBe(p0.id);
    expect(active[1].prompt).toBe('New wording');
    expect(active[2].id).not.toBe(p2.id);
    const archived = all.filter((p) => p.archivedAt !== null);
    expect(archived.map((p) => p.id).sort()).toEqual([p0.id, p2.id].sort());
    expect(archived.find((p) => p.id === p0.id)?.prompt).toBe(p0.prompt);

    // Dropping a prompt archives it, and an archived prompt nothing refers to is deleted outright:
    // "Brand new" never ran, so it goes; p0 and p2 stay while their samples do.
    await updateMonitor(db, 'u1', id, { ...monitorInput(key1), prompts: [{ id: active[0].id, name: 'Renamed', prompt: active[0].prompt, checks: edit.checks }] });
    expect(await db.select().from(monitorPrompts).where(and(eq(monitorPrompts.monitorId, id), isNull(monitorPrompts.archivedAt)))).toHaveLength(1);
    const left = await db.select({ id: monitorPrompts.id }).from(monitorPrompts).where(eq(monitorPrompts.monitorId, id));
    expect(left.map((p) => p.id).sort()).toEqual([p0.id, p1.id, p2.id].sort());
    await expect(updateMonitor(db, 'u1', id, { ...monitorInput(key1), prompts: [{ id: p0.id, ...edit, name: 'x' }] })).rejects.toThrow(/Reload/);
    await deleteMonitor(db, 'u1', id);
  });

  test('baseline resets when what the model is asked changes, not on a rename or schedule change', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0));
    const resetAt = async () => (await db.select().from(monitors).where(eq(monitors.id, id)))[0].baselineResetAt;
    const prompts = (await getMonitor(db, 'u1', id))!.prompts.map(({ id: pid, name, prompt, checks }) => ({ id: pid, name, prompt, checks }));

    await updateMonitor(db, 'u1', id, monitorInput(key1, { name: 'Renamed', schedule: 'daily', sensitivity: 'high', samplesPerPrompt: 2, prompts }), at(1));
    expect(await resetAt()).toBeNull();
    for (const [h, change] of [
      [2, { apiModel: 'gpt-other' }],
      [3, { system: 'Be brief.' }],
      [4, { maxOutputTokens: 100 }],
    ] as const) {
      await updateMonitor(db, 'u1', id, monitorInput(key1, { ...change, prompts }), at(h));
      expect(await resetAt()).toEqual(at(h));
    }
    const k3 = await addProviderKey(db, 'u1', { provider: 'anthropic', label: '', key: 'sk-ant-test-0003' });
    await updateMonitor(db, 'u1', id, monitorInput(k3.id, { provider: 'anthropic', maxOutputTokens: 100, system: 'Be brief.', prompts }), at(5));
    expect(await resetAt()).toEqual(at(5));
    await resetBaseline(db, 'u1', id, at(6));
    expect(await resetAt()).toEqual(at(6));
    await deleteMonitor(db, 'u1', id);
  });

  test('pause and resume: paused monitors are never due; resuming makes them due at once', async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0));
    await setMonitorStatus(db, 'u1', id, 'paused', at(1));
    expect((await db.select().from(monitors).where(eq(monitors.id, id)))[0]).toMatchObject({ status: 'paused', nextRunAt: null });
    await setMonitorStatus(db, 'u1', id, 'active', at(2));
    expect((await db.select().from(monitors).where(eq(monitors.id, id)))[0]).toMatchObject({ status: 'active', nextRunAt: at(2) });
    await deleteMonitor(db, 'u1', id);
  });

  test("ownership: user B cannot read, run, edit, pause, reset or delete user A's monitor", async () => {
    const { id } = await createMonitor(db, 'u1', monitorInput(key1), at(0));
    const complete = fakeComplete(() => 1);
    await runMonitor(db, id, { trigger: 'manual', complete, now: () => at(1) });

    expect(await getMonitor(db, 'u2', id)).toBeNull();
    expect(await listMonitors(db, 'u2')).toEqual([]);
    const gone = /no longer exists/;
    await expect(updateMonitor(db, 'u2', id, monitorInput(key2))).rejects.toThrow(gone);
    await expect(setMonitorStatus(db, 'u2', id, 'paused')).rejects.toThrow(gone);
    await expect(resetBaseline(db, 'u2', id)).rejects.toThrow(gone);
    await expect(deleteMonitor(db, 'u2', id)).rejects.toThrow(gone);
    await expect(runMonitorNow(db, 'u2', id, { complete, now: () => at(2) })).rejects.toThrow(UserError);
    // Same message as a monitor that never existed.
    await expect(deleteMonitor(db, 'u2', 'no-such-id')).rejects.toThrow(gone);

    expect(await db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, id))).toHaveLength(1);
    const own = await getMonitor(db, 'u1', id);
    expect(own?.runs).toHaveLength(1);
    expect(own?.status).toBe('active');

    // Deleting cascades to prompts and runs.
    await deleteMonitor(db, 'u1', id);
    expect(await db.select().from(monitorRuns).where(eq(monitorRuns.monitorId, id))).toEqual([]);
    expect(await db.select().from(monitorPrompts).where(eq(monitorPrompts.monitorId, id))).toEqual([]);
  });
});
