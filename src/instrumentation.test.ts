import type { Instrumentation } from 'next';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '@/db/client';
import { errorEvents } from '@/db/schema';
import { createTestDb } from '@/db/testing';

const shared = vi.hoisted(() => ({ getDb: (): Db => { throw new Error('no database'); } }));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => shared.getDb() }));

const { onRequestError } = await import('./instrumentation');

const request = { path: '/verify-email?token=secret-token', method: 'GET', headers: { cookie: 'session=secret-cookie', 'x-real-ip': '203.0.113.7' } };
const context: Parameters<Instrumentation.onRequestError>[2] = { routerKind: 'App Router', routePath: '/verify-email', routeType: 'render', revalidateReason: undefined };

const lines = () => vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line));

beforeEach(() => {
  vi.stubEnv('NEXT_RUNTIME', 'nodejs');
  vi.stubEnv('OPS_WEBHOOK_URL', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('onRequestError', () => {
  test('logs one line and stores the error, with nothing from the request but its method', async () => {
    const db = await createTestDb();
    shared.getDb = () => db;
    await onRequestError(Object.assign(new TypeError('secret message'), { digest: '12345' }), request, context);

    expect(lines()).toEqual([
      expect.objectContaining({ level: 'error', event: 'request_error', route: '/verify-email', type: 'render', method: 'GET', digest: '12345' }),
    ]);
    const rows = await db.select().from(errorEvents);
    expect(rows).toEqual([expect.objectContaining({ kind: 'server', source: '/verify-email', digest: '12345', count: 1 })]);
    expect(rows[0].summary).toMatch(/^TypeError at /);
    expect(JSON.stringify([lines(), rows])).not.toMatch(/secret|203\.0\.113\.7/);
  });

  test('with the database down, the log line remains, a second says why, and nothing is thrown', async () => {
    shared.getDb = () => { throw new RangeError('secret address'); };
    await expect(onRequestError(new Error('x'), request, context)).resolves.toBeUndefined();
    expect(lines().map((l) => l.event)).toEqual(['request_error', 'request_error_not_reported']);
    expect(lines()[1]).toMatchObject({ level: 'error', error: 'RangeError' });
    expect(JSON.stringify(lines())).not.toContain('secret');
  });

  test('waits two seconds at most for a database that does not answer', async () => {
    const db = await createTestDb();
    vi.spyOn(db, 'batch').mockReturnValue(new Promise<never>(() => {}));
    shared.getDb = () => db;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let returned = false;
      void Promise.resolve(onRequestError(new Error('x'), request, context)).then(() => (returned = true));
      await vi.advanceTimersByTimeAsync(1_999);
      expect(returned).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(returned).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([['a string', 'oops'], ['nothing', undefined], ['null', null]])('survives %s being thrown', async (_, thrown) => {
    const db = await createTestDb();
    shared.getDb = () => db;
    await expect(onRequestError(thrown, request, context)).resolves.toBeUndefined();
    expect((await db.select().from(errorEvents))[0].summary).toMatch(/^non-error thrown/);
  });

  test('asks a serverless host to stay up until the error is stored', async () => {
    const db = await createTestDb();
    shared.getDb = () => db;
    const waitUntil = vi.fn();
    vi.stubGlobal(Symbol.for('@next/request-context') as unknown as string, { get: () => ({ waitUntil }) });
    // Not awaited, as Next.js does not after a rendering error.
    void onRequestError(new Error('x'), request, context);
    await waitUntil.mock.calls[0][0];
    expect(await db.$count(errorEvents)).toBe(1);

    // The host is never handed a promise that fails.
    shared.getDb = () => { throw new Error('no database'); };
    void onRequestError(new Error('x'), request, context);
    await expect(waitUntil.mock.calls[1][0]).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });
});
