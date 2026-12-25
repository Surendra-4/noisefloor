import 'server-only';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { monitors, providerKeys } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { PROVIDERS } from '@/core/providers/registry';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { UserError } from './result';

export interface ProviderKeySummary {
  id: string;
  provider: string;
  label: string;
  last4: string;
  createdAt: Date;
  /** Monitors that use the key; it cannot be deleted while this is above zero. */
  monitorCount: number;
}

/**
 * Providers a user can add a key for. The simulated provider is offered only when
 * ALLOW_MOCK_PROVIDER=1 (development and tests), because a monitor always needs a key and this
 * lets a local monitor run against the mock. Read once at startup.
 */
export const keyProviders = Object.values(PROVIDERS).filter((p) => !p.anonymous && !p.runnerOnly && (p.wire !== 'mock' || process.env.ALLOW_MOCK_PROVIDER === '1'));

export async function addProviderKey(
  db: Db,
  userId: string,
  input: { provider: string; label: string; key: string },
): Promise<ProviderKeySummary> {
  const provider = keyProviders.find((p) => p.id === input.provider);
  if (!provider) throw new UserError('Choose a supported provider.');
  const row = {
    id: crypto.randomUUID(),
    userId,
    provider: provider.id,
    label: input.label || provider.label,
    ciphertext: encryptSecret(input.key),
    last4: input.key.slice(-4),
    createdAt: new Date(),
  };
  // The limit check is part of the INSERT, so parallel requests cannot each see room for one more.
  const inserted = await db.run(sql`
    INSERT INTO provider_keys (id, user_id, provider, label, ciphertext, last4, created_at)
    SELECT ${row.id}, ${userId}, ${row.provider}, ${row.label}, ${row.ciphertext}, ${row.last4}, ${row.createdAt.getTime()}
    WHERE (SELECT count(*) FROM provider_keys WHERE user_id = ${userId}) < ${planLimits.providerKeys}`);
  if (inserted.rowsAffected === 0) throw new UserError(`You can store up to ${planLimits.providerKeys} keys. Delete one first.`);
  return { id: row.id, provider: row.provider, label: row.label, last4: row.last4, createdAt: row.createdAt, monitorCount: 0 };
}

export async function listProviderKeys(db: Db, userId: string): Promise<ProviderKeySummary[]> {
  return db
    .select({
      id: providerKeys.id,
      provider: providerKeys.provider,
      label: providerKeys.label,
      last4: providerKeys.last4,
      createdAt: providerKeys.createdAt,
      monitorCount: count(monitors.id),
    })
    .from(providerKeys)
    .leftJoin(monitors, eq(monitors.keyId, providerKeys.id))
    .where(eq(providerKeys.userId, userId))
    .groupBy(providerKeys.id)
    .orderBy(desc(providerKeys.createdAt));
}

export async function deleteProviderKey(db: Db, userId: string, keyId: string): Promise<void> {
  const [inUse] = await db.select({ name: monitors.name }).from(monitors)
    .where(and(eq(monitors.keyId, keyId), eq(monitors.userId, userId)))
    .limit(1);
  if (inUse) throw new UserError(`This key is used by the monitor "${inUse.name}". Switch that monitor to another key or delete it first.`);
  const deleted = await db
    .delete(providerKeys)
    .where(and(eq(providerKeys.id, keyId), eq(providerKeys.userId, userId)))
    .returning({ id: providerKeys.id });
  if (deleted.length === 0) throw new UserError('That key no longer exists.');
}

/** The plaintext key, for the monitor runner only. Throws if the key does not belong to the user. */
export async function decryptKeyForUser(db: Db, userId: string, keyId: string): Promise<string> {
  const [row] = await db
    .select({ ciphertext: providerKeys.ciphertext })
    .from(providerKeys)
    .where(and(eq(providerKeys.id, keyId), eq(providerKeys.userId, userId)));
  if (!row) throw new Error(`Provider key ${keyId} not found for user ${userId}.`);
  return decryptSecret(row.ciphertext);
}
