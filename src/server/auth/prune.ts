import 'server-only';
import { lt, or, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { emailTokens, rateLimits, sessions } from '@/db/schema';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Deletes expired sessions, spent or expired email tokens and stale rate-limit windows. Expired rows
 * are already ignored on read; this only stops the tables growing. Run it from a daily job.
 */
export async function pruneAuthRows(db: Db, now = Date.now()): Promise<void> {
  await db.batch([
    db.delete(sessions).where(lt(sessions.expiresAt, new Date(now))),
    db.delete(emailTokens).where(or(lt(emailTokens.expiresAt, new Date(now)), isNotNull(emailTokens.usedAt))),
    // The longest window is an hour; a day leaves a wide margin.
    db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now - DAY))),
  ]);
}
