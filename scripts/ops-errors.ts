/**
 * Prints the errors recorded in the site and its jobs, latest first. "Reference" is what the error
 * page shows a visitor, for the latest occurrence.
 *
 *   pnpm ops:errors
 *   pnpm ops:errors --days 30
 *
 * With --due-since it prints the text of a GitHub issue instead, or nothing when no notice has fallen due
 * since that time. The Monitors workflow uses this while no chat webhook is set
 * (.github/workflows/monitors.yml). That text holds counts only.
 *
 *   pnpm ops:errors --due-since 2026-12-27T06:01:00Z
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { desc, gte } from 'drizzle-orm';
import { getDb, type Db } from '../src/db/client';
import { errorEvents } from '../src/db/schema';
import { countDueSince } from '../src/server/ops/errors';

const minute = (at: Date) => at.toISOString().slice(0, 16).replace('T', ' ');

/** A date and time with its zone, such as `gh` prints. Anything looser could be read as another moment. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function parseDueSince(value: string): Date {
  const at = new Date(value);
  if (!ISO_TIME.test(value) || Number.isNaN(at.getTime())) throw new Error(`--due-since must be an ISO time such as 2026-12-27T06:01:00Z, got "${value}"`);
  return at;
}

/**
 * The text of the issue about notices that fell due since `since`, or '' when none did. Counts only, never a
 * source, summary or reference: the repository may be made public, and those can hold details that must not be.
 */
export async function dueIssueBody(db: Db, since: Date): Promise<string> {
  const { server, job } = await countDueSince(db, since);
  if (server + job === 0) return '';
  return [
    `Error notices that fell due since ${minute(since)} UTC: ${server + job}. From the site (server): ${server}. From the scheduled jobs (job): ${job}.`,
    '',
    'This text holds counts only. To read the errors, run `pnpm ops:errors` with the production settings, as DEPLOY.md describes under "Errors, analytics and page speed".',
  ].join('\n');
}

async function listing(db: Db, days: number): Promise<void> {
  const rows = await db
    .select()
    .from(errorEvents)
    .where(gte(errorEvents.lastSeenAt, new Date(Date.now() - days * 24 * 60 * 60 * 1000)))
    .orderBy(desc(errorEvents.lastSeenAt));

  const table = [
    ['Last seen (UTC)', 'First seen (UTC)', 'Count', 'Kind', 'Reference', 'Source', 'Summary'],
    ...rows.map((r) => [minute(r.lastSeenAt), minute(r.firstSeenAt), String(r.count), r.kind, r.digest ?? '-', r.source, r.summary]),
  ];
  const widths = table[0].map((_, column) => Math.max(...table.map((row) => row[column].length)));

  console.log(`Errors seen in the last ${days} day(s): ${rows.length}`);
  if (rows.length > 0) for (const row of table) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd());
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { days: { type: 'string', default: '7' }, 'due-since': { type: 'string' } } });
  if (values['due-since'] !== undefined) {
    const body = await dueIssueBody(getDb(), parseDueSince(values['due-since']));
    if (body) console.log(body);
  } else {
    const days = Number(values.days);
    if (!Number.isInteger(days) || days < 1) throw new Error(`--days must be a positive integer, got "${values.days}"`);
    await listing(getDb(), days);
  }
}
