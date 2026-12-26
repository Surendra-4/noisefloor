import { connection } from 'next/server';
import { checkCronSecret } from '@/server/cron-secret';
import { dispatchUnlessStarted, utcDayStart } from '@/server/pipeline/dispatch';

const noStore = { 'Cache-Control': 'no-store' };

/** A monitors run that began this recently counts as this hour's run (the workflow is meant to run hourly). */
const MONITORS_WINDOW_MS = 50 * 60 * 1000;

/**
 * GET /api/cron/daily-run: called once a day by Vercel's cron (vercel.json) with
 * `Authorization: Bearer $CRON_SECRET`. It is a fallback for GitHub's scheduler, which can leave a
 * repository's schedules unstarted: it starts the "Daily run" workflow unless a run of it began today (UTC)
 * and is still going or succeeded, and the "Monitors" workflow unless one began in the last 50 minutes.
 * So when GitHub's own schedule works, this does nothing. It needs GITHUB_DISPATCH_TOKEN; the repository
 * is GITHUB_DISPATCH_REPO or, on Vercel, the project's own git repository.
 */
export async function GET(request: Request) {
  await connection();
  const auth = checkCronSecret(request);
  if (auth === 'unset') return Response.json({ error: 'The cron secret is not configured.' }, { status: 503, headers: noStore });
  if (auth === 'wrong') return Response.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  const repo = process.env.GITHUB_DISPATCH_REPO || (owner && slug ? `${owner}/${slug}` : null);
  if (!token || !repo) {
    const missing = token ? 'GITHUB_DISPATCH_REPO' : 'GITHUB_DISPATCH_TOKEN';
    return Response.json({ error: `The fallback trigger is not configured: ${missing} is not set.` }, { status: 503, headers: noStore });
  }

  const config = { repo, token, ref: process.env.GITHUB_DISPATCH_REF || 'main' };
  const now = new Date();
  const daily = await dispatchUnlessStarted('daily-run.yml', utcDayStart(now), config);
  const monitors = await dispatchUnlessStarted('monitors.yml', new Date(now.getTime() - MONITORS_WINDOW_MS), config);
  const failed = daily.action === 'failed' || monitors.action === 'failed';
  // The response goes to Vercel's cron log; the function log keeps the cause too.
  if (failed) console.error('Daily-run fallback: a request to GitHub failed', { daily, monitors });
  return Response.json({ daily, monitors }, { status: failed ? 502 : 200, headers: noStore });
}
