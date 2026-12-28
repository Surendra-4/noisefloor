import { describe, expect, it } from 'vitest';
import { dispatchUnlessStarted, utcDayStart } from './dispatch';

type Call = { url: string; method: string; headers: Record<string, string>; body: string | null };

/** A fake GitHub: answers the runs list with `runs`, and the dispatch with `dispatchStatus`. */
function github(runs: Array<{ status: string; conclusion: string | null; created_at: string }>, opts: { listStatus?: number; dispatchStatus?: number } = {}) {
  const calls: Call[] = [];
  const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', headers: (init?.headers ?? {}) as Record<string, string>, body: (init?.body as string) ?? null });
    if (url.endsWith('/dispatches')) return new Response(null, { status: opts.dispatchStatus ?? 204 });
    return Response.json({ workflow_runs: runs }, { status: opts.listStatus ?? 200 });
  }) as typeof fetch;
  return { fake, calls };
}

const since = new Date('2026-12-26T00:00:00Z');
const config = (fake: typeof fetch) => ({ repo: 'owner/name', token: 'secret-token', ref: 'main', fetch: fake });

describe('dispatchUnlessStarted', () => {
  it('starts the workflow when no run has begun since the cut-off', async () => {
    const { fake, calls } = github([]);
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toEqual({ workflow: 'daily-run.yml', action: 'dispatched' });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://api.github.com/repos/owner/name/actions/workflows/daily-run.yml/runs?per_page=30&created=%3E%3D2026-12-26T00%3A00%3A00Z');
    expect(calls[0].headers.Authorization).toBe('Bearer secret-token');
    expect(calls[0].headers['User-Agent']).toBeTruthy();
    expect(calls[1]).toMatchObject({ url: 'https://api.github.com/repos/owner/name/actions/workflows/daily-run.yml/dispatches', method: 'POST', body: '{"ref":"main"}' });
  });

  it.each([
    ['still going', { status: 'in_progress', conclusion: null }],
    ['queued', { status: 'queued', conclusion: null }],
    ['finished well', { status: 'completed', conclusion: 'success' }],
  ])('does nothing when a run from today is %s', async (_label, run) => {
    const { fake, calls } = github([{ ...run, created_at: '2026-12-26T03:41:10Z' }]);
    const outcome = await dispatchUnlessStarted('daily-run.yml', since, config(fake));
    expect(outcome).toMatchObject({ workflow: 'daily-run.yml', action: 'skipped' });
    expect(calls).toHaveLength(1);
  });

  it.each(['failure', 'cancelled', 'timed_out'])('starts it again when today’s only run ended in %s', async (conclusion) => {
    const { fake, calls } = github([{ status: 'completed', conclusion, created_at: '2026-12-26T03:41:10Z' }]);
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toMatchObject({ action: 'dispatched' });
    expect(calls).toHaveLength(2);
  });

  it('ignores a run that began before the cut-off even if GitHub returns it', async () => {
    const { fake } = github([{ status: 'completed', conclusion: 'success', created_at: '2026-12-25T12:50:56Z' }]);
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toMatchObject({ action: 'dispatched' });
  });

  describe('with a limit on the runs since the cut-off', () => {
    const run = (conclusion: string | null, hour: string, status = 'completed') => ({ status, conclusion, created_at: `2026-12-26T${hour}:00:00Z` });
    const capped = (fake: typeof fetch) => ({ ...config(fake), maxRuns: 2 });

    it('still starts after one failed run', async () => {
      const { fake, calls } = github([run('failure', '04')]);
      expect(await dispatchUnlessStarted('daily-run.yml', since, capped(fake))).toMatchObject({ action: 'dispatched' });
      expect(calls).toHaveLength(2);
    });

    it.each([
      ['two failed', 'failure'],
      ['one failed and one cancelled', 'cancelled'],
    ])('starts nothing after %s', async (_label, second) => {
      const { fake, calls } = github([run(second, '06'), run('failure', '04')]);
      expect(await dispatchUnlessStarted('daily-run.yml', since, capped(fake))).toEqual({
        workflow: 'daily-run.yml',
        action: 'skipped',
        reason: '2 runs were already started since 2026-12-26T00:00:00Z',
      });
      expect(calls).toHaveLength(1);
    });

    it.each([
      ['succeeded', run('success', '06'), 'finished'],
      ['is still going', run(null, '06', 'in_progress'), 'still going'],
    ])('names the run that %s, not the limit', async (_label, latest, state) => {
      const { fake } = github([latest, run('failure', '04')]);
      expect(await dispatchUnlessStarted('daily-run.yml', since, capped(fake))).toMatchObject({ action: 'skipped', reason: `a run started at 2026-12-26T06:00:00Z (${state})` });
    });

    it('does not count runs from before the cut-off', async () => {
      const { fake } = github([run('failure', '04'), { status: 'completed', conclusion: 'failure', created_at: '2026-12-25T22:00:00Z' }]);
      expect(await dispatchUnlessStarted('daily-run.yml', since, capped(fake))).toMatchObject({ action: 'dispatched' });
    });

    it('has no limit when none is given', async () => {
      const { fake } = github([run('failure', '08'), run('failure', '06'), run('failure', '04')]);
      expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toMatchObject({ action: 'dispatched' });
    });
  });

  it('reports a refused token without starting anything', async () => {
    const { fake, calls } = github([], { listStatus: 401 });
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toEqual({ workflow: 'daily-run.yml', action: 'failed', step: 'list', status: 401 });
    expect(calls).toHaveLength(1);
  });

  it('reports a dispatch that GitHub refused', async () => {
    const { fake } = github([], { dispatchStatus: 403 });
    expect(await dispatchUnlessStarted('monitors.yml', since, config(fake))).toEqual({ workflow: 'monitors.yml', action: 'failed', step: 'dispatch', status: 403 });
  });

  it.each([
    ['has no list of runs', () => Response.json({ message: 'unexpected' })],
    ['is not JSON', () => new Response('<html>busy</html>', { status: 200 })],
  ])('starts nothing when the reply %s', async (_label, reply) => {
    const calls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return reply();
    }) as typeof fetch;
    const outcome = await dispatchUnlessStarted('daily-run.yml', since, config(fake));
    expect(outcome).toEqual({ workflow: 'daily-run.yml', action: 'failed', step: 'list', status: 200, reason: 'the reply did not list runs' });
    expect(calls).toHaveLength(1);
  });

  it('reports a request that never got a reply and does not throw', async () => {
    const fake = (async () => {
      throw new Error('The operation timed out.');
    }) as unknown as typeof fetch;
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toEqual({
      workflow: 'daily-run.yml',
      action: 'failed',
      step: 'list',
      status: null,
      reason: 'The operation timed out.',
    });
  });

  it('names the dispatch step when the reply is lost after the list was read', async () => {
    const fake = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/dispatches')) throw new Error('socket hang up');
      return Response.json({ workflow_runs: [] });
    }) as typeof fetch;
    expect(await dispatchUnlessStarted('daily-run.yml', since, config(fake))).toMatchObject({ action: 'failed', step: 'dispatch', status: null });
  });
});

describe('utcDayStart', () => {
  it('is midnight UTC of the same UTC day', () => {
    expect(utcDayStart(new Date('2026-12-26T04:37:12Z')).toISOString()).toBe('2026-12-26T00:00:00.000Z');
    expect(utcDayStart(new Date('2026-12-26T23:59:59Z')).toISOString()).toBe('2026-12-26T00:00:00.000Z');
  });
});
