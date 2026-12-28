import 'server-only';
import { and, desc, eq, gte, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { errorEvents } from '@/db/schema';
import { sha256Hex } from '@/server/crypto';
import { log } from '@/server/log';
import { safeErrorSummary } from '@/server/safe-error';
import { notifyOps } from './notify';

export interface ErrorReport {
  kind: 'server' | 'client' | 'job';
  /** Route pattern, kind of email, page path or script name. */
  source: string;
  /**
   * server and job: `safeErrorSummary(err)` or fixed text, never a raw message; it is sent to the owner's chat.
   * client: the browser's `name: message`, cleaned and cut by the route. That is free text which can quote
   * what a visitor typed, so it is stored but never logged or sent.
   */
  summary: string;
  digest?: string | null;
}

const SUMMARY_LENGTH = 300;
const RENOTIFY_MS = 6 * 60 * 60 * 1000;
/** Anyone can send browser reports, so only the most recently seen ones are kept. */
export const MAX_CLIENT_ERRORS = 200;

/**
 * Counts one occurrence on the row for this error, and returns whether to tell the owner now: the
 * first time, and then at most every six hours while it keeps happening. Most server summaries hold
 * the error's name and first stack frame, so the fingerprint is per place; a build that moves the
 * frame makes an error that survives the deploy count as new.
 *
 * The upsert and the claim on the notification run in one transaction. The claim is its own
 * statement because one page can throw the same error several times in a millisecond, and an
 * upsert's returned row could not tell which of them came first.
 */
export async function recordError(db: Db, { kind, source, summary: full, digest = null }: ErrorReport, now = Date.now()): Promise<boolean> {
  const at = new Date(now);
  const summary = full.slice(0, SUMMARY_LENGTH);
  const fingerprint = sha256Hex(JSON.stringify([kind, source, summary]));
  const [, claimed] = await db.batch([
    db
      .insert(errorEvents)
      .values({ fingerprint, kind, source, summary, digest, count: 1, firstSeenAt: at, lastSeenAt: at })
      .onConflictDoUpdate({ target: errorEvents.fingerprint, set: { digest, count: sql`${errorEvents.count} + 1`, lastSeenAt: at } }),
    db
      .update(errorEvents)
      .set({ lastNotifiedAt: at })
      .where(
        and(
          eq(errorEvents.fingerprint, fingerprint),
          or(isNull(errorEvents.lastNotifiedAt), lte(errorEvents.lastNotifiedAt, new Date(now - RENOTIFY_MS))),
        ),
      )
      .returning({ fingerprint: errorEvents.fingerprint }),
  ]);
  if (kind === 'client') {
    const isClient = eq(errorEvents.kind, 'client');
    const newest = db.select({ id: errorEvents.fingerprint }).from(errorEvents).where(isClient).orderBy(desc(errorEvents.lastSeenAt)).limit(MAX_CLIENT_ERRORS);
    await db.delete(errorEvents).where(and(isClient, notInArray(errorEvents.fingerprint, newest)));
  }
  return claimed.length > 0;
}

/**
 * How many errors in the site (`server`) and in the jobs (`job`) had a notice to the owner fall due at or
 * after `since`, whether or not a webhook took it (see `recordError`). Browser reports are left out: anyone
 * can post those, so they must not be able to open an issue (.github/workflows/monitors.yml).
 */
export async function countDueSince(db: Db, since: Date): Promise<{ server: number; job: number }> {
  const count = (kind: 'server' | 'job') => db.$count(errorEvents, and(eq(errorEvents.kind, kind), gte(errorEvents.lastNotifiedAt, since)));
  const [server, job] = await Promise.all([count('server'), count('job')]);
  return { server, job };
}

/** An email that could not be sent, by the error's name only: the provider's reply can quote the address (see `sendEmail`). */
export const emailFailure = (source: string, err: unknown): ErrorReport => ({
  kind: 'server',
  source,
  summary: `email not sent: ${err instanceof Error ? err.name : typeof err}`,
});

/** Records an error in the site or a job, and tells the owner when due. Never throws: without a database, a log line is what is left. */
export async function reportError(db: Db, report: ErrorReport): Promise<void> {
  try {
    if (await recordError(db, report)) await notifyOps(`${report.kind} error in ${report.source}\n${report.summary}`);
  } catch (err) {
    log.error('error_not_recorded', { kind: report.kind, source: report.source, error: safeErrorSummary(err) });
  }
}
