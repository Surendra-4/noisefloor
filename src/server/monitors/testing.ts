import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import type { Complete } from '@/core/providers';
import { createDb, type Db } from '@/db/client';
import { alertChannels, users } from '@/db/schema';
import { addProviderKey } from '@/server/accounts/keys';
import { encryptSecret } from '@/server/crypto';
import type { MonitorInput } from './input';

/*
 * Test fixtures for the monitor services. Fakes answer "PASS" or "FAIL"; every prompt's check is
 * `contains PASS`, so a fake decides each sample's outcome directly.
 */

export const T0 = Date.parse('2026-12-01T00:00:00Z');
export const HOUR = 3_600_000;
/** An IP literal, so alert delivery needs no DNS; tests stub `fetch`. */
export const WEBHOOK = 'https://93.184.215.14/hook';

/**
 * A migrated database with users u1 and u2, each holding one OpenAI key. Like `createTestDb`, but
 * returns the URL so a test can open a second connection to the same file.
 */
export async function setupDb() {
  process.env.ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
  const url = `file:${join(mkdtempSync(join(tmpdir(), 'noisefloor-monitors-')), 'test.db')}`;
  const db = createDb(url, undefined);
  await migrate(db, { migrationsFolder: 'drizzle' });
  const createdAt = new Date(T0);
  await db.insert(users).values([
    { id: 'u1', email: 'a@example.com', passwordHash: 'x', emailVerifiedAt: createdAt, createdAt },
    { id: 'u2', email: 'b@example.com', passwordHash: 'x', emailVerifiedAt: createdAt, createdAt },
  ]);
  const key1 = await addProviderKey(db, 'u1', { provider: 'openai', label: '', key: 'sk-test-user-one-0001' });
  const key2 = await addProviderKey(db, 'u2', { provider: 'openai', label: '', key: 'sk-test-user-two-0002' });
  return { db, url, key1: key1.id, key2: key2.id };
}

export async function addWebhooks(db: Db, userId: string, n: number) {
  await db.insert(alertChannels).values(
    Array.from({ length: n }, (_, i) => ({ id: `${userId}-ch${i}`, userId, kind: 'webhook' as const, target: encryptSecret(`${WEBHOOK}/${i}`), label: `hook ${i}`, createdAt: new Date(T0) })),
  );
}

export function monitorInput(keyId: string, overrides: Partial<MonitorInput> = {}): MonitorInput {
  return {
    name: 'Support bot prompts',
    provider: 'openai',
    apiModel: 'gpt-test',
    keyId,
    system: null,
    maxOutputTokens: 256,
    samplesPerPrompt: 3,
    schedule: 'hourly',
    sensitivity: 'medium',
    prompts: Array.from({ length: 8 }, (_, i) => ({ name: `Prompt ${i}`, prompt: `Question ${i}`, checks: [{ type: 'contains', value: 'PASS' }] })),
    ...overrides,
  };
}

/** mulberry32, so every simulated sequence is reproducible. */
export function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A fake provider whose pass probability for a prompt is `passRate(prompt)`, read at call time. */
export function fakeComplete(passRate: (prompt: string) => number, seed = 1, servedModel = 'gpt-test-0001'): Complete {
  const rand = rng(seed);
  return async (req) => ({
    ok: true,
    text: rand() < passRate(req.prompt) ? 'PASS' : 'FAIL',
    finishReason: 'stop',
    latencyMs: 120,
    ttftMs: 40,
    inputTokens: 10,
    outputTokens: 2,
    servedModel,
    fingerprint: null,
    attempts: 1,
  });
}
