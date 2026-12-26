import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Db } from '../src/db/client';
import { errorEvents } from '../src/db/schema';
import { createTestDb } from '../src/db/testing';

const shared = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../src/db/client', async (original) => ({ ...(await original<typeof import('../src/db/client')>()), getDb: () => shared.db }));
vi.mock('../src/config/models', async (original) => ({
  ...(await original<typeof import('../src/config/models')>()),
  TRACKED_MODELS: [{ id: 'openai/test-model', provider: 'openai', apiModel: 'test-model', name: 'Test model', vendor: 'OpenAI', pinned: false, pricing: null }],
}));
// Every call is refused, as after a key expires. The provider's words name the account.
vi.mock('../src/core/providers', async (original) => ({
  ...(await original<typeof import('../src/core/providers')>()),
  complete: async () => ({ ok: false, error: { kind: 'auth', message: 'key of acme@example.com expired', httpStatus: 401, retryable: false }, latencyMs: 5, attempts: 1 }),
}));

const argv = process.argv;
const listeners = process.listeners('uncaughtException');

beforeEach(() => {
  process.argv = ['node', 'scripts/run-daily.ts'];
  vi.stubEnv('OPENAI_API_KEY', 'k');
  vi.stubEnv('CRON_SECRET', '');
  vi.stubEnv('OPS_WEBHOOK_URL', 'https://hooks.example.com/x');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
// The script handles its own crashes; left in place, that handler would end the test process.
afterAll(() => {
  for (const listener of process.listeners('uncaughtException')) if (!listeners.includes(listener)) process.off('uncaughtException', listener);
});

test('a model whose first calls are all refused is reported to the owner, without the provider’s words', async () => {
  const db: Db = await createTestDb();
  shared.db = db;
  await import('./run-daily'); // The script is its own entry point: importing it runs it.

  const summary = "openai/test-model: first 3 calls failed (auth); the provider's message is in the stored samples";
  const rows = await db.select().from(errorEvents);
  expect(rows).toEqual([expect.objectContaining({ kind: 'job', source: 'daily-run', summary, count: 1 })]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const message = String(vi.mocked(fetch).mock.calls[0][1]?.body);
  expect(JSON.parse(message).text).toContain(summary);
  expect(message).not.toContain('acme');
});
