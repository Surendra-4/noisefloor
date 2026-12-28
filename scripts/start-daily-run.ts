/**
 * Starts the "Daily run" workflow when GitHub's own schedule has not. GitHub can start a schedule hours
 * late or not at all, so the Monitors workflow runs this each time GitHub does start it, with the
 * workflow's own token (.github/workflows/monitors.yml). A run asked for this way does start, although
 * most other things that token does start no workflow
 * (https://docs.github.com/en/actions/concepts/security/github_token).
 *
 *   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/name pnpm start:daily-run
 *
 * It never starts the run before the daily slot, because speed is meant to be measured at about the same
 * hour, nor in the last half hour of the day, when the run would be counted as the next day's. It starts
 * nothing when a run from today (UTC) is still going or has succeeded, or when two runs have already begun
 * today. It prints one line and exits 0 even when it could not start the run: GitHub's own schedule may
 * still do that.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dispatchUnlessStarted, utcDayStart, type DispatchConfig, type DispatchOutcome } from '../src/server/pipeline/dispatch';

const WORKFLOW = 'daily-run.yml';

/** The time of day (UTC) from which the daily run may be started: the `cron:` line of daily-run.yml. A test compares the two. */
export const DAILY_SLOT_UTC = { hour: 3, minute: 41 };

/**
 * No start once today has this many runs, whoever started them. A failed or cancelled run does not count as
 * done, so without a limit every later Monitors run would start another, and each attempt can use over an
 * hour of the free Actions minutes.
 */
const MAX_RUNS_PER_DAY = 2;

/**
 * The last time of day (UTC) at which the run is still started. The job needs a few minutes to reach the
 * script, and the script stamps its answers with the day it starts in (scripts/run-daily.ts). A run asked
 * for in the last minutes of a day would be counted as the next day's, hours before that day's slot.
 */
export const DAILY_LAST_START_UTC = { hour: 23, minute: 30 };

export type StartOutcome = DispatchOutcome | { workflow: string; action: 'too-early' | 'too-late' };

const timeToday = (today: Date, { hour, minute }: { hour: number; minute: number }) => {
  const at = new Date(today);
  at.setUTCHours(hour, minute);
  return at;
};

/**
 * Starts today's run unless it is before the slot or too close to midnight, a run from today is going or
 * done, or the day has had its attempts.
 */
export async function startDailyRun(now: Date, config: DispatchConfig): Promise<StartOutcome> {
  const today = utcDayStart(now);
  if (now < timeToday(today, DAILY_SLOT_UTC)) return { workflow: WORKFLOW, action: 'too-early' };
  if (now > timeToday(today, DAILY_LAST_START_UTC)) return { workflow: WORKFLOW, action: 'too-late' };
  return dispatchUnlessStarted(WORKFLOW, today, { ...config, maxRuns: MAX_RUNS_PER_DAY });
}

const twoDigits = (n: number) => String(n).padStart(2, '0');
const clock = ({ hour, minute }: { hour: number; minute: number }) => `${twoDigits(hour)}:${twoDigits(minute)}`;

function describeOutcome(outcome: StartOutcome, now: Date): string {
  switch (outcome.action) {
    case 'too-early':
      return `Daily run not started: it is ${now.toISOString().slice(11, 16)} UTC, before the daily slot at ${clock(DAILY_SLOT_UTC)} UTC.`;
    case 'too-late':
      return `Daily run not started: it is ${now.toISOString().slice(11, 16)} UTC, after ${clock(DAILY_LAST_START_UTC)} UTC, too late for a run to count as today's.`;
    case 'dispatched':
      return 'Daily run started: no run from today (UTC) was still going or had succeeded.';
    case 'skipped':
      return `Daily run not started: ${outcome.reason}.`;
    case 'failed': {
      const what = outcome.step === 'list' ? 'listing its runs' : 'asking GitHub to start it';
      const why = outcome.reason ?? `HTTP ${outcome.status}`;
      // GitHub turns a line that starts with ::warning:: into an annotation on the run's page. It reads one line only.
      return `::warning::The daily run could not be started: ${what} failed (${why.replace(/\s+/g, ' ')}).`;
    }
  }
}

/** The line to print for these settings at this time. GitHub is only called when both settings are there. */
export async function run(env: Record<string, string | undefined>, now: Date, fetchImpl?: typeof fetch): Promise<string> {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_DISPATCH_REF: ref } = env;
  if (!token || !repo) {
    return 'Usage: GITHUB_TOKEN=<token> GITHUB_REPOSITORY=<owner/name> pnpm start:daily-run\nNothing was done: both must be set. The Monitors workflow sets them itself.';
  }
  return describeOutcome(await startDailyRun(now, { repo, token, ref: ref || 'main', fetch: fetchImpl }), now);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(await run(process.env, new Date()));
}
