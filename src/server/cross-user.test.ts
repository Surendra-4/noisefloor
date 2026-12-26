import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '@/db/client';
import { alertChannels, monitorPrompts, monitorRuns, monitors, providerKeys, users } from '@/db/schema';

/*
 * User u2, signed in, submits every action that names an object with the id of an object of u1's.
 * The calls go through the real actions, services and database; only the request (cookie, redirect) and
 * the network are fakes. u1 then submits the same forms, which shows that the refusals were about ownership.
 */

const request = vi.hoisted(() => ({ db: null as unknown, token: '' }));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => request.db }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: request.token }), set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: 'noisefloor.test' }),
}));
vi.mock('next/cache', () => ({ io: async () => {}, refresh: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
const network = vi.fn(async () => new Response('{"error":{"message":"no"}}', { status: 401 }));
vi.stubGlobal('fetch', network);

const accountActions = await import('@/server/accounts/actions');
const monitorActions = await import('@/server/monitors/actions');
const { listChannels } = await import('@/server/accounts/channels');
const { createSession } = await import('@/server/auth/session');
const { createMonitor } = await import('@/server/monitors/service');
const { getMonitor } = await import('@/server/monitors/queries');
const { addWebhooks, monitorInput, setupDb } = await import('@/server/monitors/testing');

const { db, key1, key2 } = await setupDb();
request.db = db;
await addWebhooks(db, 'u1', 1);
const channel = 'u1-ch0';
const tokens = { u1: (await createSession(db, 'u1')).token, u2: (await createSession(db, 'u2')).token };

const one = { schedule: 'manual' as const, samplesPerPrompt: 1, prompts: monitorInput(key1).prompts.slice(0, 1) };
const theirs = (await createMonitor(db, 'u1', monitorInput(key1, one))).id;
const own = (await createMonitor(db, 'u2', monitorInput(key2, one))).id;
const theirPrompt = (await getMonitor(db, 'u1', theirs))!.prompts[0];

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [name, value] of Object.entries(fields)) f.set(name, value);
  return f;
};
const monitorForm = (id: string, keyId: string, prompts: unknown = one.prompts) => {
  const fields = Object.entries({ ...monitorInput(keyId, one), system: '' }).map(([name, value]) => [name, String(value)]);
  return form({ ...Object.fromEntries(fields), id, prompts: JSON.stringify(prompts) });
};

/** Every action that takes an object's id, given u1's object. The key in the monitor form is the caller's own. */
const attempts: Array<[string, (callersKey: string) => Promise<unknown>, RegExp]> = [
  ['updateMonitor', (key) => monitorActions.updateMonitor(null, monitorForm(theirs, key)), /monitor no longer exists/],
  ['setMonitorStatus', () => monitorActions.setMonitorStatus(null, form({ id: theirs, status: 'paused' })), /monitor no longer exists/],
  ['resetBaseline', () => monitorActions.resetBaseline(null, form({ id: theirs })), /monitor no longer exists/],
  ['runMonitorNow', () => monitorActions.runMonitorNow(null, form({ id: theirs })), /monitor no longer exists/],
  ['sendTestAlert', () => accountActions.sendTestAlert(null, form({ id: channel })), /channel no longer exists/],
  ['deleteMonitor', () => monitorActions.deleteMonitor(null, form({ id: theirs })), /monitor no longer exists/],
  ['deleteChannel', () => accountActions.deleteChannel(null, form({ id: channel })), /channel no longer exists/],
  ['deleteProviderKey', () => accountActions.deleteProviderKey(null, form({ id: key1 })), /key no longer exists/],
];

/** Everything stored for a user, so "nothing changed" means every column of every row. */
const everythingOf = async (d: Db, userId: string) => ({
  user: await d.select().from(users).where(eq(users.id, userId)),
  keys: await d.select().from(providerKeys).where(eq(providerKeys.userId, userId)).orderBy(asc(providerKeys.id)),
  channels: await d.select().from(alertChannels).where(eq(alertChannels.userId, userId)),
  monitors: await d.select().from(monitors).where(eq(monitors.userId, userId)),
  prompts: await d.select().from(monitorPrompts).innerJoin(monitors, eq(monitors.id, monitorPrompts.monitorId)).where(eq(monitors.userId, userId)),
  runs: await d.select().from(monitorRuns).innerJoin(monitors, eq(monitors.id, monitorRuns.monitorId)).where(eq(monitors.userId, userId)),
});

beforeEach(() => {
  network.mockClear();
});

describe('user B with the id of an object of user A', () => {
  test('every action of these modules is covered, apart from the two that only create', () => {
    const covered = ['createMonitor', ...attempts.map(([name]) => name)];
    const all = [...Object.keys(monitorActions), ...Object.keys(accountActions)].filter((name) => name !== 'addProviderKey' && name !== 'addChannel');
    expect(all.sort()).toEqual(covered.sort());
  });

  test.each(attempts)('%s is refused as if the object did not exist, and changes nothing', async (_, run, message) => {
    request.token = tokens.u2;
    const before = await everythingOf(db, 'u1');
    expect(await run(key2)).toEqual({ ok: false, error: expect.stringMatching(message) });
    expect(await everythingOf(db, 'u1')).toEqual(before);
    expect(network).not.toHaveBeenCalled();
  });

  test('B cannot make a monitor run on A’s key, when creating it or later', async () => {
    request.token = tokens.u2;
    const before = await everythingOf(db, 'u2');
    const refused = { ok: false, error: expect.stringMatching(/one of your saved API keys/) };
    expect(await monitorActions.createMonitor(null, monitorForm('', key1))).toEqual(refused);
    expect(await monitorActions.updateMonitor(null, monitorForm(own, key1))).toEqual(refused);
    expect(await everythingOf(db, 'u2')).toEqual(before);
  });

  test('B cannot pull A’s prompt into a monitor of their own', async () => {
    request.token = tokens.u2;
    const before = await everythingOf(db, 'u1');
    const prompts = [{ id: theirPrompt.id, name: 'mine now', prompt: 'x', checks: theirPrompt.checks }];
    expect(await monitorActions.updateMonitor(null, monitorForm(own, key2, prompts))).toEqual({ ok: false, error: expect.stringMatching(/changed elsewhere/) });
    expect(await everythingOf(db, 'u1')).toEqual(before);
  });

  test('B’s channel list does not show A’s channel', async () => {
    expect((await listChannels(db, 'u1')).map((c) => c.id)).toEqual([channel]);
    expect(await listChannels(db, 'u2')).toEqual([]);
  });
});

describe('user A with the same forms', () => {
  // In the order above, so the monitor and the channel are deleted last and the key after the monitor using it.
  test.each(attempts)('%s goes through', async (name, run) => {
    request.token = tokens.u1;
    // Deleting a monitor redirects to the list; the others return a result. The refused test alert is the fake endpoint's 401.
    if (name === 'deleteMonitor') await expect(run(key1)).rejects.toThrow('redirect /monitors');
    else if (name === 'sendTestAlert') expect(await run(key1)).toEqual({ ok: false, error: 'The test alert was not delivered. The endpoint returned HTTP 401.' });
    else expect(await run(key1)).toMatchObject({ ok: true });
  });

  test('and leaves B’s monitor and key alone', async () => {
    expect(await db.select().from(monitors)).toMatchObject([{ id: own, userId: 'u2' }]);
    expect(await db.select().from(providerKeys)).toMatchObject([{ id: key2, userId: 'u2' }]);
  });
});
