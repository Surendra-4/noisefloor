import { connection } from 'next/server';
import { getDb } from '@/db/client';
import { pruneAuthRows } from '@/server/auth/prune';
import { checkCronSecret } from '@/server/cron-secret';
import { log } from '@/server/log';
import { dispatchUnlessStarted, utcDayStart } from '@/server/pipeline/dispatch';
import { safeErrorSummary } from '@/server/safe-error';

const noStore = { 'Cache-Control': 'no-store' };

/** A monitors run that began this recently counts as this hour's run (the workflow is meant to run hourly). */
const MONITORS_WINDOW_MS = 50 * 60 * 1000;

/**
 * GET /api/cron/daily-run: called once a day by Vercel's cron (vercel.json) with
 * `Authorization: Bearer $CRON_SECRET`. It does two things:
 *
 * - The daily clean-up, always (`cleanup` in the answer says how it went).
 * - A fallback for GitHub's scheduler, which can leave a repository's schedules unstarted: it starts the
 *   "Daily run" workflow unless a run of it began today (UTC) and is still going or succeeded, and the
 *   "Monitors" workflow unless one began in the last 50 minutes. When GitHub's own schedule works, it
 *   starts nothing. It needs GITHUB_DISPATCH_TOKEN; the repository is GITHUB_DISPATCH_REPO or, on Vercel,
 *   the project's own git repository.
 */
export async function GET(request: Request) {
  await connection();
  const auth = checkCronSecret(request);
  if (auth === 'unset') return Response.json({ error: 'The cron secret is not configured.' }, { status: 503, headers: noStore });
  if (auth === 'wrong') return Response.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });

  // Awaited only for the answer, so that a database that does not respond cannot keep the runs below from starting.
  const cleanup = cleanUp();

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  const repo = process.env.GITHUB_DISPATCH_REPO || (owner && slug ? `${owner}/${slug}` : null);
  if (!token || !repo) {
    // The fallback is optional (DEPLOY.md, step 13), so without it the call still succeeds when the
    // clean-up did: Vercel's cron log should not show a failure every day for a setting nobody chose.
    const missing = token ? 'GITHUB_DISPATCH_REPO' : 'GITHUB_DISPATCH_TOKEN';
    const fallback = `not configured: ${missing} is not set`;
    const done = await cleanup;
    return Response.json({ fallback, cleanup: done }, { status: done === 'done' ? 200 : 500, headers: noStore });
  }

  const config = { repo, token, ref: process.env.GITHUB_DISPATCH_REF || 'main' };
  const now = new Date();
  const daily = await dispatchUnlessStarted('daily-run.yml', utcDayStart(now), config);
  const monitors = await dispatchUnlessStarted('monitors.yml', new Date(now.getTime() - MONITORS_WINDOW_MS), config);
  const failed = daily.action === 'failed' || monitors.action === 'failed';
  // The response goes to Vercel's cron log; the function log keeps the cause too.
  for (const o of [daily, monitors]) {
    if (o.action !== 'failed') continue;
    // `fetch` quotes a malformed Authorization header whole in its error, so the token is cut out.
    const reason = o.reason?.split(token).join('[token]') ?? null;
    log.error('daily_run_fallback_failed', { workflow: o.workflow, step: o.step, status: o.status, reason });
  }
  const done = await cleanup;
  return Response.json({ daily, monitors, cleanup: done }, { status: failed ? 502 : done === 'done' ? 200 : 500, headers: noStore });
}

/**
 * The daily run prunes as well, but it can stop for weeks (no free minutes left, a disabled workflow), and
 * the privacy policy promises this every day. Never rejects.
 */
async function cleanUp(): Promise<'done' | 'failed'> {
  try {
    await pruneAuthRows(getDb());
    return 'done';
  } catch (err) {
    log.error('daily_cleanup_failed', { error: safeErrorSummary(err) });
    return 'failed';
  }
}
