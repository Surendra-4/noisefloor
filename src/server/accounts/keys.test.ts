import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createTestDb } from '@/db/testing';
import { monitors, providerKeys, users } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { addProviderKey, decryptKeyForUser, deleteProviderKey, listProviderKeys } from './keys';
import { UserError } from './result';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
});
afterAll(() => {
  delete process.env.ENCRYPTION_KEY;
});

describe('provider keys', async () => {
  const db = await createTestDb();
  const now = new Date();
  await db.insert(users).values([
    { id: 'u1', email: 'a@example.com', passwordHash: 'x', createdAt: now },
    { id: 'u2', email: 'b@example.com', passwordHash: 'x', createdAt: now },
  ]);
  const SECRET = 'sk-proj-abcdefghijklmnop9876';

  test('stores ciphertext and last 4 only; lists without the key; decrypts for the owner only', async () => {
    const added = await addProviderKey(db, 'u1', { provider: 'openai', label: '', key: SECRET });
    expect(added).toMatchObject({ provider: 'openai', label: 'OpenAI', last4: '9876', monitorCount: 0 });
    expect(JSON.stringify(added)).not.toContain(SECRET);

    const [row] = await db.select().from(providerKeys);
    expect(row.ciphertext).not.toContain(SECRET);
    expect(row.ciphertext).not.toContain('abcdefgh');

    const listed = await listProviderKeys(db, 'u1');
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(SECRET);
    expect(Object.keys(listed[0]).sort()).toEqual(['createdAt', 'id', 'label', 'last4', 'monitorCount', 'provider']);

    expect(await decryptKeyForUser(db, 'u1', added.id)).toBe(SECRET);
    const err = await decryptKeyForUser(db, 'u2', added.id).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(SECRET);
    expect(await listProviderKeys(db, 'u2')).toEqual([]);
  });

  test('rejects providers outside the registry and the simulated provider', async () => {
    await expect(addProviderKey(db, 'u2', { provider: 'acme', label: '', key: SECRET })).rejects.toThrow(UserError);
    await expect(addProviderKey(db, 'u2', { provider: 'mock', label: '', key: SECRET })).rejects.toThrow(UserError);
  });

  test(`enforces the plan limit of ${planLimits.providerKeys}`, async () => {
    for (let i = 0; i < planLimits.providerKeys; i++) await addProviderKey(db, 'u2', { provider: 'anthropic', label: `k${i}`, key: `sk-ant-${i}xxxxxxxx` });
    await expect(addProviderKey(db, 'u2', { provider: 'anthropic', label: 'extra', key: 'sk-ant-extra-xxxx' })).rejects.toThrow(/up to 5 keys/);
  });

  test('parallel adds cannot exceed the plan limit', async () => {
    await db.insert(users).values({ id: 'u3', email: 'c@example.com', passwordHash: 'x', createdAt: now });
    const results = await Promise.allSettled(
      Array.from({ length: planLimits.providerKeys + 4 }, (_, i) => addProviderKey(db, 'u3', { provider: 'openai', label: `p${i}`, key: `sk-parallel-${i}xxxx` })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(planLimits.providerKeys);
    expect(results.filter((r) => r.status === 'rejected').every((r) => (r as PromiseRejectedResult).reason instanceof UserError)).toBe(true);
    expect(await listProviderKeys(db, 'u3')).toHaveLength(planLimits.providerKeys);
  });

  test('refuses to delete a key a monitor uses, and only deletes your own', async () => {
    const key = await addProviderKey(db, 'u1', { provider: 'google', label: 'Gemini', key: 'AIzaSyExampleKey1234' });
    await db.insert(monitors).values({
      id: 'm1', userId: 'u1', name: 'Support bot', provider: 'google', apiModel: 'gemini', keyId: key.id,
      maxOutputTokens: 100, samplesPerPrompt: 1, schedule: 'daily', createdAt: now, updatedAt: now,
    });
    expect((await listProviderKeys(db, 'u1')).find((k) => k.id === key.id)?.monitorCount).toBe(1);
    await expect(deleteProviderKey(db, 'u1', key.id)).rejects.toThrow(/Support bot/);
    await expect(deleteProviderKey(db, 'u2', key.id)).rejects.toThrow(/no longer exists/);

    await db.delete(monitors);
    await deleteProviderKey(db, 'u1', key.id);
    expect((await listProviderKeys(db, 'u1')).some((k) => k.id === key.id)).toBe(false);
  });
});
