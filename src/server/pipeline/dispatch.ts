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
  fetch?: typeof fetch;
}

export type DispatchOutcome =
  | { workflow: string; action: 'dispatched' }
  | { workflow: string; action: 'skipped'; reason: string }
  | { workflow: string; action: 'failed'; step: 'list' | 'dispatch'; status: number };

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
 * `since` is still going or has succeeded. Never throws for an HTTP error: the outcome says what happened.
 */
export async function dispatchUnlessStarted(workflow: string, since: Date, config: DispatchConfig): Promise<DispatchOutcome> {
  const call = config.fetch ?? fetch;
  const base = `${API}/repos/${config.repo}/actions/workflows/${encodeURIComponent(workflow)}`;
  const created = encodeURIComponent(`>=${since.toISOString().slice(0, 19)}Z`);

  const list = await call(`${base}/runs?per_page=30&created=${created}`, { headers: headers(config.token), signal: AbortSignal.timeout(15_000) });
  if (!list.ok) return { workflow, action: 'failed', step: 'list', status: list.status };
  const body = (await list.json()) as { workflow_runs?: WorkflowRun[] };
  const started = (body.workflow_runs ?? []).filter((run) => new Date(run.created_at) >= since && counts(run));
  if (started.length > 0) {
    const first = started[started.length - 1];
    return { workflow, action: 'skipped', reason: `a run started at ${first.created_at} (${first.status === 'completed' ? 'finished' : 'still going'})` };
  }

  const dispatch = await call(`${base}/dispatches`, {
    method: 'POST',
    headers: { ...headers(config.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: config.ref }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!dispatch.ok) return { workflow, action: 'failed', step: 'dispatch', status: dispatch.status };
  return { workflow, action: 'dispatched' };
}

/** 00:00 UTC of the day `now` falls in: the daily run is keyed by the UTC day. */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
