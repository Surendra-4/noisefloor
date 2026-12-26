import 'server-only';
import { lt, or, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { emailTokens, errorEvents, rateLimits, sessions } from '@/db/schema';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Deletes expired sessions, spent or expired email tokens and stale rate-limit windows, and error events
 * not seen for 90 days. Expired rows are already ignored on read, but some hold an email or IP address, and
 * the privacy policy says when they go. Runs in the daily run and, as that can stop, in the site's own
 * daily cron job too (src/app/api/cron/daily-run).
 */
export async function pruneAuthRows(db: Db, now = Date.now()): Promise<void> {
  await db.batch([
    db.delete(sessions).where(lt(sessions.expiresAt, new Date(now))),
    db.delete(emailTokens).where(or(lt(emailTokens.expiresAt, new Date(now)), isNotNull(emailTokens.usedAt))),
    // The longest window is a day (manual monitor runs per user), so a row older than that has expired.
    db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now - DAY))),
    db.delete(errorEvents).where(lt(errorEvents.lastSeenAt, new Date(now - 90 * DAY))),
  ]);
}
