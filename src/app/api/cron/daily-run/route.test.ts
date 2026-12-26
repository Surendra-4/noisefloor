import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '@/db/client';
import { rateLimits } from '@/db/schema';
import { createTestDb } from '@/db/testing';

const shared = vi.hoisted(() => ({ getDb: (): Db => { throw new Error('no database'); } }));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => shared.getDb() }));
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), connection: async () => {} }));

const { GET } = await import('./route');

const call = (authorization = 'Bearer s3cret') => GET(new Request('https://site.example/api/cron/daily-run', { headers: { authorization } }));
const lines = () => vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line));

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  shared.getDb = () => db;
  vi.stubEnv('CRON_SECRET', 's3cret');
  vi.stubEnv('GITHUB_DISPATCH_TOKEN', 'gh-token');
  vi.stubEnv('GITHUB_DISPATCH_REPO', 'owner/name');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a request to GitHub that fails is logged with its reason, once per workflow', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
  expect((await call()).status).toBe(502);
  expect(lines()).toEqual(
    ['daily-run.yml', 'monitors.yml'].map((workflow) =>
      expect.objectContaining({ event: 'daily_run_fallback_failed', workflow, step: 'list', status: null, reason: 'fetch failed' }),
    ),
  );
});

test('the token stays out of the log when fetch quotes it', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Headers.append: "Bearer gh-token" is an invalid header value.'))));
  await call();
  expect(lines()[0].reason).toBe('Headers.append: "Bearer [token]" is an invalid header value.');
  expect(JSON.stringify(lines())).not.toContain('gh-token');
});

describe('the daily clean-up', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const keys = async () => (await db.select().from(rateLimits)).map((r) => r.key);

  beforeEach(async () => {
    await db.insert(rateLimits).values([
      { key: 'login:email:old@example.com', windowStart: new Date(Date.now() - 2 * DAY), count: 1 },
      { key: 'fresh', windowStart: new Date(), count: 1 },
    ]);
    // GitHub: no run has started, and it accepts the request to start one.
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => (init?.method === 'POST' ? new Response(null, { status: 204 }) : Response.json({ workflow_runs: [] }))));
  });

  test('runs when the dispatch settings are missing', async () => {
    vi.stubEnv('GITHUB_DISPATCH_TOKEN', '');
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ fallback: expect.stringContaining('GITHUB_DISPATCH_TOKEN'), cleanup: 'done' });
    expect(await keys()).toEqual(['fresh']);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('does not run without the secret', async () => {
    expect((await call('Bearer wrong')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await call()).status).toBe(503);
    expect(await keys()).toHaveLength(2);
  });

  test('a failure changes nothing else in the answer, turns the call into a failure, and is logged', async () => {
    const good = await call();
    const answer = await good.json();
    expect(answer).toMatchObject({ daily: { action: 'dispatched' }, monitors: { action: 'dispatched' }, cleanup: 'done' });

    shared.getDb = () => { throw new Error('secret address'); };
    const bad = await call();
    expect(good.status).toBe(200);
    expect(bad.status).toBe(500);
    expect(await bad.json()).toEqual({ ...answer, cleanup: 'failed' });
    expect(lines()).toEqual([expect.objectContaining({ event: 'daily_cleanup_failed', error: expect.stringMatching(/^Error at /) })]);
  });

  test('a database that does not respond does not keep the runs from starting', async () => {
    vi.spyOn(db, 'batch').mockReturnValue(new Promise<never>(() => {}));
    void call();
    // Two workflows, each one request to list its runs and one to start it.
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
  });
});
