import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site } from '@/config/site';
import { errorEvents } from '@/db/schema';
import { createTestDb } from '@/db/testing';
import { pruneAuthRows } from '@/server/auth/prune';
import { countDueSince, emailFailure, MAX_CLIENT_ERRORS, recordError, reportError, type ErrorReport } from './errors';

const T0 = Date.UTC(2026, 11, 26);
const HOUR = 60 * 60 * 1000;
const error: ErrorReport = { kind: 'server', source: '/models/[provider]/[model]', summary: 'TypeError at render (page.js:1:2)', digest: '111' };

describe('recordError', () => {
  test('one row per distinct error: counts occurrences, keeps the first time and the latest digest', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0);
    await recordError(db, { ...error, digest: '222' }, T0 + 5);
    const rows = await db.select().from(errorEvents);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'server',
      source: error.source,
      summary: error.summary,
      digest: '222',
      count: 2,
      firstSeenAt: new Date(T0),
      lastSeenAt: new Date(T0 + 5),
      lastNotifiedAt: new Date(T0),
    });
    expect(rows[0].fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  test('another kind, source or summary is another error', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0);
    await recordError(db, { ...error, kind: 'job' }, T0);
    await recordError(db, { ...error, source: '/faq' }, T0);
    await recordError(db, { ...error, summary: 'RangeError at render (page.js:1:2)' }, T0);
    expect(await db.$count(errorEvents)).toBe(4);
  });

  test('the owner is due a message on the first occurrence, then once per six hours', async () => {
    const db = await createTestDb();
    expect(await recordError(db, error, T0)).toBe(true);
    expect(await recordError(db, error, T0 + 1)).toBe(false);
    expect(await recordError(db, error, T0 + 6 * HOUR - 1)).toBe(false);
    expect(await recordError(db, error, T0 + 6 * HOUR)).toBe(true);
    expect(await recordError(db, error, T0 + 6 * HOUR + 1)).toBe(false);
  });

  test('of several occurrences in the same millisecond, exactly one is due and all are counted', async () => {
    const db = await createTestDb();
    for (const at of [T0, T0 + 6 * HOUR]) {
      const due = await Promise.all(Array.from({ length: 5 }, () => recordError(db, error, at)));
      expect(due.filter(Boolean)).toHaveLength(1);
    }
    expect((await db.select().from(errorEvents))[0].count).toBe(10);
  });

  test('a long summary is cut', async () => {
    const db = await createTestDb();
    await recordError(db, { ...error, summary: 'x'.repeat(1000) }, T0);
    expect((await db.select().from(errorEvents))[0].summary).toHaveLength(300);
  });

  test('browser reports are capped at the most recently seen; other kinds are untouched', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0 - HOUR);
    await db.insert(errorEvents).values(
      Array.from({ length: MAX_CLIENT_ERRORS }, (_, i) => {
        const at = new Date(T0 + i);
        return { fingerprint: `made-up-${i}`, kind: 'client' as const, source: `/made-up/${i}`, summary: 'Error: x', count: 1, firstSeenAt: at, lastSeenAt: at };
      }),
    );
    await recordError(db, { kind: 'client', source: '/newest', summary: 'Error: x' }, T0 + HOUR);
    const client = (await db.select().from(errorEvents).where(eq(errorEvents.kind, 'client'))).map((r) => r.source);
    expect(client).toHaveLength(MAX_CLIENT_ERRORS);
    expect(client).not.toContain('/made-up/0');
    expect(client).toEqual(expect.arrayContaining(['/made-up/1', '/newest']));
    expect(await db.$count(errorEvents, eq(errorEvents.kind, 'server'))).toBe(1);
  });

  test('the daily prune deletes errors not seen for 90 days', async () => {
    const db = await createTestDb();
    const day = 24 * HOUR;
    await recordError(db, error, T0 - 91 * day);
    await recordError(db, { ...error, source: '/faq' }, T0 - 89 * day);
    await pruneAuthRows(db, T0);
    expect((await db.select().from(errorEvents)).map((r) => r.source)).toEqual(['/faq']);
  });
});

describe('countDueSince', () => {
  const since = new Date(T0);

  test('counts nothing when nothing fell due', async () => {
    const db = await createTestDb();
    expect(await countDueSince(db, since)).toEqual({ server: 0, job: 0 });
  });

  test('counts site and job errors apart, and leaves out browser reports', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0 + 1);
    await recordError(db, { ...error, source: '/faq' }, T0 + 2);
    await recordError(db, { ...error, kind: 'job' }, T0 + 3);
    await recordError(db, { ...error, kind: 'client' }, T0 + 4);
    expect(await countDueSince(db, since)).toEqual({ server: 2, job: 1 });
  });

  test('takes a notice that fell due at that moment, not one from before it', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0 - 1);
    await recordError(db, { ...error, kind: 'job' }, T0);
    expect(await countDueSince(db, since)).toEqual({ server: 0, job: 1 });
  });

  test('goes by the notice, not by the latest occurrence', async () => {
    const db = await createTestDb();
    await recordError(db, error, T0 - HOUR);
    await recordError(db, error, T0 + HOUR); // seen again, but the next notice is only due after six hours
    expect(await countDueSince(db, since)).toEqual({ server: 0, job: 0 });
    await recordError(db, error, T0 + 5 * HOUR);
    expect(await countDueSince(db, since)).toEqual({ server: 1, job: 0 });
  });
});

describe('reportError', () => {
  beforeEach(() => {
    vi.stubEnv('OPS_WEBHOOK_URL', 'https://hooks.example.com/x');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('tells the owner about a new error, not about a repeat', async () => {
    const db = await createTestDb();
    await reportError(db, error);
    await reportError(db, error);
    expect(fetch).toHaveBeenCalledTimes(1);
    const { text } = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(text).toBe(`Noisefloor (${new URL(site.url).host}): server error in ${error.source}\n${error.summary}`);
  });

  test('without a working database it logs that and does not throw', async () => {
    const db = await createTestDb();
    await db.run('DROP TABLE error_events');
    await expect(reportError(db, error)).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(JSON.parse(vi.mocked(console.error).mock.calls[0][0])).toMatchObject({
      event: 'error_not_recorded',
      kind: 'server',
      source: error.source,
      error: expect.stringMatching(/^LibsqlBatchError at /),
    });
  });
});

test('emailFailure keeps the name of the error and nothing of its message', () => {
  const refused = Object.assign(new Error('Resend returned HTTP 403: reader@example.com is not allowed'), { name: 'ResendHttp403' });
  expect(emailFailure('auth email', refused)).toEqual({ kind: 'server', source: 'auth email', summary: 'email not sent: ResendHttp403' });
  expect(emailFailure('auth email', 'reader@example.com').summary).toBe('email not sent: string');
});
