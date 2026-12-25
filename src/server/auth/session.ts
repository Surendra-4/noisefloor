import 'server-only';
import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { sessions, users } from '@/db/schema';
import { randomToken, sha256Hex } from '@/server/crypto';
import { SESSION_TTL_MS } from './cookie';

export interface SessionUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export interface NewSession {
  /** Goes in the cookie and nowhere else. */
  token: string;
  expiresAt: Date;
}

export async function createSession(db: Db, userId: string, now = Date.now()): Promise<NewSession> {
  const token = randomToken();
  const expiresAt = new Date(now + SESSION_TTL_MS);
  await db.insert(sessions).values({ id: sha256Hex(token), userId, expiresAt, createdAt: new Date(now) });
  return { token, expiresAt };
}

/**
 * The session's user, or null when the token is unknown or expired. Slides the expiry forward
 * once less than half the lifetime remains, so active users stay signed in without a write per request.
 */
export async function validateSession(db: Db, token: string, now = Date.now()): Promise<SessionUser | null> {
  const id = sha256Hex(token);
  const [row] = await db
    .select({ expiresAt: sessions.expiresAt, id: users.id, email: users.email, verifiedAt: users.emailVerifiedAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id));
  if (!row) return null;
  const remaining = row.expiresAt.getTime() - now;
  if (remaining <= 0) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  if (remaining < SESSION_TTL_MS / 2) {
    await db.update(sessions).set({ expiresAt: new Date(now + SESSION_TTL_MS) }).where(eq(sessions.id, id));
  }
  return { id: row.id, email: row.email, emailVerified: row.verifiedAt !== null };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sha256Hex(token)));
}

export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
