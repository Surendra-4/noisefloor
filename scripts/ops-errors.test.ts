import { describe, expect, it } from 'vitest';
import { createTestDb } from '../src/db/testing';
import { recordError } from '../src/server/ops/errors';
import { dueIssueBody, parseDueSince } from './ops-errors';

const since = new Date('2026-12-27T06:01:00Z');
const later = since.getTime() + 60_000;

describe('dueIssueBody', () => {
  it('gives the counts and nothing that was recorded', async () => {
    const db = await createTestDb();
    const secret = { summary: 'TypeError at distinctive-summary (distinctive-file.js:1:2)', digest: 'distinctive-digest' };
    await recordError(db, { kind: 'server', source: '/distinctive-route', ...secret }, later);
    await recordError(db, { kind: 'job', source: 'distinctive-job', ...secret }, later);
    await recordError(db, { kind: 'job', source: 'daily-run', summary: 'another distinctive-summary' }, later);
    await recordError(db, { kind: 'client', source: '/distinctive-page', summary: 'Error: distinctive-browser-text' }, later);

    const body = await dueIssueBody(db, since);
    expect(body).toContain('since 2026-12-27 06:01 UTC: 3. From the site (server): 1. From the scheduled jobs (job): 2.');
    expect(body).toContain('pnpm ops:errors');
    expect(body).toContain('"Errors, analytics and page speed"');
    expect(body).not.toContain('distinctive');
  });

  it('is empty when nothing fell due, or only browser reports did', async () => {
    const db = await createTestDb();
    expect(await dueIssueBody(db, since)).toBe('');
    await recordError(db, { kind: 'client', source: '/faq', summary: 'Error: x' }, later);
    expect(await dueIssueBody(db, since)).toBe('');
  });
});

describe('parseDueSince', () => {
  it.each(['2026-12-27T06:01:00Z', '2026-12-27T06:01Z', '2026-12-27T06:01:00.000Z', '2026-12-27T11:31:00+05:30'])('reads %s', (value) => {
    expect(parseDueSince(value).toISOString()).toBe('2026-12-27T06:01:00.000Z');
  });

  it.each(['', 'yesterday', '24', '2026-12-27', '2026-12-27 06:01:00', '2026-12-27T06:01:00', '2026-13-27T06:01:00Z'])('refuses "%s"', (value) => {
    expect(() => parseDueSince(value)).toThrow(`--due-since must be an ISO time such as 2026-12-27T06:01:00Z, got "${value}"`);
  });
});
