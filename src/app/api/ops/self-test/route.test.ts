import { afterEach, expect, test, vi } from 'vitest';
import { safeErrorSummary } from '@/server/safe-error';

vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), connection: async () => {} }));

const { GET } = await import('./route');

const call = (authorization?: string) => GET(new Request('https://site.example/api/ops/self-test', { headers: authorization ? { authorization } : {} }));

afterEach(() => vi.unstubAllEnvs());

test('answers 503 while the server has no secret', async () => {
  vi.stubEnv('CRON_SECRET', '');
  expect((await call('Bearer anything')).status).toBe(503);
});

test('answers 401 without the secret, or with a wrong one', async () => {
  vi.stubEnv('CRON_SECRET', 's3cret');
  expect((await call()).status).toBe(401);
  expect((await call('Bearer other')).status).toBe(401);
});

test('with the secret it throws, under a name that is easy to find in the error list', async () => {
  vi.stubEnv('CRON_SECRET', 's3cret');
  const err = await call('Bearer s3cret').catch((e: unknown) => e);
  expect(safeErrorSummary(err)).toMatch(/^SelfTestError at .*route\.ts:\d+:\d+\)?$/);
});
