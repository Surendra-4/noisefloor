/**
 * Prints the errors recorded in the site and its jobs, latest first. "Reference" is what the error
 * page shows a visitor, for the latest occurrence.
 *
 *   pnpm ops:errors
 *   pnpm ops:errors --days 30
 */
import { parseArgs } from 'node:util';
import { desc, gte } from 'drizzle-orm';
import { getDb } from '../src/db/client';
import { errorEvents } from '../src/db/schema';

const { values } = parseArgs({ options: { days: { type: 'string', default: '7' } } });
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1) throw new Error(`--days must be a positive integer, got "${values.days}"`);

const rows = await getDb()
  .select()
  .from(errorEvents)
  .where(gte(errorEvents.lastSeenAt, new Date(Date.now() - days * 24 * 60 * 60 * 1000)))
  .orderBy(desc(errorEvents.lastSeenAt));

const minute = (at: Date) => at.toISOString().slice(0, 16).replace('T', ' ');
const table = [
  ['Last seen (UTC)', 'First seen (UTC)', 'Count', 'Kind', 'Reference', 'Source', 'Summary'],
  ...rows.map((r) => [minute(r.lastSeenAt), minute(r.firstSeenAt), String(r.count), r.kind, r.digest ?? '-', r.source, r.summary]),
];
const widths = table[0].map((_, column) => Math.max(...table.map((row) => row[column].length)));

console.log(`Errors seen in the last ${days} day(s): ${rows.length}`);
if (rows.length > 0) for (const row of table) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd());
