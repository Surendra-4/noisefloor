/**
 * Starting a GitHub Actions workflow from outside GitHub. GitHub's own scheduler can leave a repository's
 * schedules unstarted (it did for this project's first day), so the site's daily cron job starts the daily
 * run itself when GitHub has not. No database: only GitHub's REST API, through an injected `fetch`.
 */

export interface DispatchConfig {
  /** "owner/name" of the repository that holds the workflows. */
  repo: string;
  /** A token allowed to read and start Actions runs in that repository (fine-grained: Actions, read and write). */
  token: string;
  /** The branch whose workflow file runs. */
  ref: string;
  /**
   * Start nothing once this many runs have begun since the cut-off, whatever became of them and whoever
   * started them. Absent: no limit. At most 30, the number of runs one list request reads (`per_page`).
   */
  maxRuns?: number;
  fetch?: typeof fetch;
}

export type DispatchOutcome =
  | { workflow: string; action: 'dispatched' }
  | { workflow: string; action: 'skipped'; reason: string }
  /** `status` is GitHub's HTTP status, or null when no reply arrived (a network error or the time limit). */
  | { workflow: string; action: 'failed'; step: 'list' | 'dispatch'; status: number | null; reason?: string };

interface WorkflowRun {
  status: string | null;
  conclusion: string | null;
  created_at: string;
}

const API = 'https://api.github.com';

const headers = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'daily-run-fallback',
});

/** A run that is still going, or finished well, means the work is taken care of. A failed or cancelled one does not. */
const counts = (run: WorkflowRun) => run.status !== 'completed' || run.conclusion === 'success';

/**
 * Starts `workflow` (a file name under .github/workflows) unless a run of it that began at or after
 * `since` is still going or has succeeded, or `config.maxRuns` runs have begun by then. Never throws: a refusal, a reply that is not a list of runs, a
 * network error and the time limit all come back as a `failed` outcome, which the caller logs. A reply that
 * cannot be read is a failure and not "nothing has started", so it never starts a second run.
 */
export async function dispatchUnlessStarted(workflow: string, since: Date, config: DispatchConfig): Promise<DispatchOutcome> {
  const call = config.fetch ?? fetch;
  const base = `${API}/repos/${config.repo}/actions/workflows/${encodeURIComponent(workflow)}`;
  const created = encodeURIComponent(`>=${since.toISOString().slice(0, 19)}Z`);

  let step: 'list' | 'dispatch' = 'list';
  try {
    const list = await call(`${base}/runs?per_page=30&created=${created}`, { headers: headers(config.token), signal: AbortSignal.timeout(15_000) });
    if (!list.ok) return { workflow, action: 'failed', step, status: list.status };
    const body = (await list.json().catch(() => null)) as { workflow_runs?: WorkflowRun[] } | null;
    if (!Array.isArray(body?.workflow_runs)) return { workflow, action: 'failed', step, status: list.status, reason: 'the reply did not list runs' };
    const recent = body.workflow_runs.filter((run) => new Date(run.created_at) >= since);
    const started = recent.filter(counts);
    if (started.length > 0) {
      const first = started[started.length - 1];
      return { workflow, action: 'skipped', reason: `a run started at ${first.created_at} (${first.status === 'completed' ? 'finished' : 'still going'})` };
    }
    // The list holds the newest 30 runs at most, which is enough to reach any limit up to 30.
    if (config.maxRuns !== undefined && recent.length >= config.maxRuns) {
      return { workflow, action: 'skipped', reason: `${recent.length} runs were already started since ${since.toISOString().slice(0, 19)}Z` };
    }

    step = 'dispatch';
    const dispatch = await call(`${base}/dispatches`, {
      method: 'POST',
      headers: { ...headers(config.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: config.ref }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!dispatch.ok) return { workflow, action: 'failed', step, status: dispatch.status };
    return { workflow, action: 'dispatched' };
  } catch (error) {
    // A token with a line break in it is quoted whole in fetch's own error message, so it is cut out here.
    const reason = (error instanceof Error ? error.message : String(error)).split(config.token).join('[token]');
    return { workflow, action: 'failed', step, status: null, reason };
  }
}

/** 00:00 UTC of the day `now` falls in: the daily run is keyed by the UTC day. */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
