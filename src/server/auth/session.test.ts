import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { createTestDb } from '@/db/testing';
import { emailTokens, rateLimits, sessions, users } from '@/db/schema';
import { sha256Hex } from '@/server/crypto';
import { SESSION_TTL_MS } from './cookie';
import { pruneAuthRows } from './prune';
import { createSession, deleteSession, deleteUserSessions, validateSession } from './session';
import { consumeEmailToken, createEmailToken } from './tokens';

const DAY = 24 * 60 * 60 * 1000;

describe('sessions and email tokens', async () => {
  const db = await createTestDb();
  await db.insert(users).values({ id: 'u1', email: 'a@example.com', passwordHash: 'x', createdAt: new Date(0) });
  const t0 = Date.UTC(2026, 0, 1);

  test('stores only the token hash and validates the cookie value', async () => {
    const { token, expiresAt } = await createSession(db, 'u1', t0);
    expect(expiresAt.getTime()).toBe(t0 + SESSION_TTL_MS);
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, 'u1'));
    expect(row.id).toBe(sha256Hex(token));
    expect(row.id).not.toContain(token);
    expect(await validateSession(db, token, t0 + DAY)).toEqual({ id: 'u1', email: 'a@example.com', emailVerified: false });
    expect(await validateSession(db, 'not-a-token', t0)).toBeNull();
  });

  test('renews only when less than half the lifetime remains', async () => {
    const { token } = await createSession(db, 'u1', t0);
    const expiry = async () => (await db.select().from(sessions).where(eq(sessions.id, sha256Hex(token))))[0].expiresAt.getTime();
    await validateSession(db, token, t0 + 10 * DAY);
    expect(await expiry()).toBe(t0 + SESSION_TTL_MS);
    await validateSession(db, token, t0 + 16 * DAY);
    expect(await expiry()).toBe(t0 + 16 * DAY + SESSION_TTL_MS);
  });

  test('expired sessions are rejected and removed', async () => {
    const { token } = await createSession(db, 'u1', t0);
    expect(await validateSession(db, token, t0 + SESSION_TTL_MS)).toBeNull();
    expect(await db.select().from(sessions).where(eq(sessions.id, sha256Hex(token)))).toHaveLength(0);
  });

  test('logout and sign-out-everywhere', async () => {
    const a = await createSession(db, 'u1', t0);
    const b = await createSession(db, 'u1', t0);
    await deleteSession(db, a.token);
    expect(await validateSession(db, a.token, t0)).toBeNull();
    expect(await validateSession(db, b.token, t0)).not.toBeNull();
    await deleteUserSessions(db, 'u1');
    expect(await validateSession(db, b.token, t0)).toBeNull();
  });

  test('email tokens are single use and purpose bound', async () => {
    const token = await createEmailToken(db, 'u1', 'verify', t0);
    expect(await consumeEmailToken(db, token, 'reset', t0)).toBeNull();
    expect(await consumeEmailToken(db, token, 'verify', t0)).toBe('u1');
    expect(await consumeEmailToken(db, token, 'verify', t0)).toBeNull();
  });

  test('email tokens expire: verify after 24 h, reset after 1 h', async () => {
    const verify = await createEmailToken(db, 'u1', 'verify', t0);
    expect(await consumeEmailToken(db, verify, 'verify', t0 + DAY)).toBeNull();
    const verify2 = await createEmailToken(db, 'u1', 'verify', t0);
    expect(await consumeEmailToken(db, verify2, 'verify', t0 + DAY - 1)).toBe('u1');
    const reset = await createEmailToken(db, 'u1', 'reset', t0);
    expect(await consumeEmailToken(db, reset, 'reset', t0 + 60 * 60 * 1000)).toBeNull();
  });

  test('a newer token revokes the older unused one', async () => {
    const first = await createEmailToken(db, 'u1', 'reset', t0);
    const second = await createEmailToken(db, 'u1', 'reset', t0);
    expect(await consumeEmailToken(db, first, 'reset', t0)).toBeNull();
    expect(await consumeEmailToken(db, second, 'reset', t0)).toBe('u1');
  });

  test('simultaneous uses of one token: exactly one wins', async () => {
    const token = await createEmailToken(db, 'u1', 'verify', t0);
    const results = await Promise.all([1, 2, 3].map(() => consumeEmailToken(db, token, 'verify', t0)));
    expect(results.filter(Boolean)).toEqual(['u1']);
  });

  test('pruning removes expired and spent rows only', async () => {
    await db.delete(sessions);
    await db.delete(emailTokens);
    const live = await createSession(db, 'u1', t0);
    await createSession(db, 'u1', t0 - SESSION_TTL_MS - 1);
    const unused = await createEmailToken(db, 'u1', 'verify', t0);
    const used = await createEmailToken(db, 'u1', 'reset', t0);
    await consumeEmailToken(db, used, 'reset', t0);
    await db.insert(rateLimits).values([
      { key: 'old', windowStart: new Date(t0 - 2 * DAY), count: 1 },
      { key: 'new', windowStart: new Date(t0), count: 1 },
    ]);
    await pruneAuthRows(db, t0);
    expect((await db.select().from(sessions)).map((s) => s.id)).toEqual([sha256Hex(live.token)]);
    expect((await db.select().from(emailTokens)).map((t) => t.id)).toEqual([sha256Hex(unused)]);
    expect((await db.select().from(rateLimits)).map((r) => r.key)).toEqual(['new']);
  });
});
