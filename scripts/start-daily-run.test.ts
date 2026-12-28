import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAILY_LAST_START_UTC, DAILY_SLOT_UTC, run, startDailyRun } from './start-daily-run';

const at = (time: string) => new Date(`2026-12-27T${time}Z`);
const env = { GITHUB_TOKEN: 'secret-token', GITHUB_REPOSITORY: 'owner/name' };

/** A fake GitHub: answers the runs list with `runs`, and accepts a dispatch. */
function github(runs: Array<{ status: string; conclusion: string | null; created_at: string }> = [], listStatus = 200) {
  const calls: Array<{ url: string; method: string; body: string | null }> = [];
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', body: (init?.body as string) ?? null });
    if (String(input).endsWith('/dispatches')) return new Response(null, { status: 204 });
    return Response.json({ workflow_runs: runs }, { status: listStatus });
  }) as typeof fetch;
  return { fake, calls };
}

it('uses the time the daily run is scheduled for', () => {
  const workflow = readFileSync(new URL('../.github/workflows/daily-run.yml', import.meta.url), 'utf8');
  const crons = [...workflow.matchAll(/^\s*-\s*cron:\s*"([^"]*)"/gm)].map((match) => match[1]);
  expect(crons).toEqual([`${DAILY_SLOT_UTC.minute} ${DAILY_SLOT_UTC.hour} * * *`]);
});

describe('startDailyRun', () => {
  const config = (fake: typeof fetch) => ({ repo: 'owner/name', token: 'secret-token', ref: 'main', fetch: fake });

  it.each(['00:00:00', '02:10:00', '03:40:59.999'])('does nothing at %s UTC, before the slot', async (time) => {
    const { fake, calls } = github();
    expect(await startDailyRun(at(time), config(fake))).toEqual({ workflow: 'daily-run.yml', action: 'too-early' });
    expect(calls).toHaveLength(0);
  });

  it.each(['23:30:00.001', '23:45:00', '23:59:59'])('does nothing at %s UTC, too close to midnight for the run to count as that day', async (time) => {
    const { fake, calls } = github();
    expect(DAILY_LAST_START_UTC).toEqual({ hour: 23, minute: 30 });
    expect(await startDailyRun(at(time), config(fake))).toEqual({ workflow: 'daily-run.yml', action: 'too-late' });
    expect(calls).toHaveLength(0);
  });

  it.each(['03:41:00', '13:39:00', '23:30:00'])('starts the run at %s UTC when none has started today', async (time) => {
    const { fake, calls } = github();
    expect(await startDailyRun(at(time), config(fake))).toEqual({ workflow: 'daily-run.yml', action: 'dispatched' });
    // Runs are looked for from midnight UTC, not from the slot: one started just after midnight counts too.
    expect(calls[0].url).toContain('created=%3E%3D2026-12-27T00%3A00%3A00Z');
    expect(calls[1]).toMatchObject({ method: 'POST', body: '{"ref":"main"}' });
    expect(calls[1].url).toBe('https://api.github.com/repos/owner/name/actions/workflows/daily-run.yml/dispatches');
  });

  const failed = (created_at: string) => ({ status: 'completed', conclusion: 'failure', created_at });

  it('tries a second time after a failed run', async () => {
    const { fake } = github([failed('2026-12-27T06:01:00Z')]);
    expect(await startDailyRun(at('13:39:00'), config(fake))).toMatchObject({ action: 'dispatched' });
  });

  it('gives up for the day after two runs', async () => {
    const { fake, calls } = github([failed('2026-12-27T13:39:00Z'), failed('2026-12-27T06:01:00Z')]);
    expect(await startDailyRun(at('18:57:00'), config(fake))).toEqual({
      workflow: 'daily-run.yml',
      action: 'skipped',
      reason: '2 runs were already started since 2026-12-27T00:00:00Z',
    });
    expect(calls).toHaveLength(1);
  });

  it('starts nothing when a run from today is still going', async () => {
    const { fake, calls } = github([{ status: 'in_progress', conclusion: null, created_at: '2026-12-27T10:33:00Z' }]);
    expect(await startDailyRun(at('13:39:00'), config(fake))).toMatchObject({ action: 'skipped' });
    expect(calls).toHaveLength(1);
  });
});

describe('run', () => {
  it('says why it started nothing when it is too early', async () => {
    const { fake } = github();
    expect(await run(env, at('02:10:30'), fake)).toBe('Daily run not started: it is 02:10 UTC, before the daily slot at 03:41 UTC.');
  });

  it('says why it started nothing when it is too late', async () => {
    const { fake } = github();
    expect(await run(env, at('23:47:10'), fake)).toBe("Daily run not started: it is 23:47 UTC, after 23:30 UTC, too late for a run to count as today's.");
  });

  it('says that it started the run', async () => {
    const { fake } = github();
    expect(await run(env, at('06:01:00'), fake)).toBe('Daily run started: no run from today (UTC) was still going or had succeeded.');
  });

  it('names the run that made it skip', async () => {
    const { fake } = github([{ status: 'completed', conclusion: 'success', created_at: '2026-12-27T10:33:00Z' }]);
    expect(await run(env, at('13:39:00'), fake)).toBe('Daily run not started: a run started at 2026-12-27T10:33:00Z (finished).');
  });

  it('starts the run on the branch it is given', async () => {
    const { fake, calls } = github();
    await run({ ...env, GITHUB_DISPATCH_REF: 'staging' }, at('06:01:00'), fake);
    expect(calls[1].body).toBe('{"ref":"staging"}');
  });

  it('turns a refusal into a warning, not an error', async () => {
    const { fake, calls } = github([], 403);
    expect(await run(env, at('06:01:00'), fake)).toBe('::warning::The daily run could not be started: listing its runs failed (HTTP 403).');
    expect(calls).toHaveLength(1);
  });

  it('never prints the token, and keeps a long reason on one line', async () => {
    const fake = (async () => {
      throw new Error('Headers.append: "Bearer secret-token"\nis an invalid header value.');
    }) as unknown as typeof fetch;
    expect(await run(env, at('06:01:00'), fake)).toBe(
      '::warning::The daily run could not be started: listing its runs failed (Headers.append: "Bearer [token]" is an invalid header value.).',
    );
  });

  it.each([
    ['no token', { GITHUB_REPOSITORY: 'owner/name' }],
    ['no repository', { GITHUB_TOKEN: 'secret-token' }],
    ['neither', {}],
  ])('prints how to use it and calls nobody with %s', async (_label, settings) => {
    const { fake, calls } = github();
    const line = await run(settings, at('06:01:00'), fake);
    expect(line).toMatch(/^Usage: /);
    expect(line).not.toContain('secret-token');
    expect(calls).toHaveLength(0);
  });
});
