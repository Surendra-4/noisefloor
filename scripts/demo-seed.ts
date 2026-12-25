/**
 * Fills a local database with simulated history so the site can be previewed without API keys.
 *
 *   pnpm demo:seed              90 days ending today
 *   pnpm demo:seed --days 120
 *
 * Every call goes through the real runner and detector; only the provider is simulated
 * (`createMockComplete`). Rows of real models are never touched.
 */
import { parseArgs } from 'node:util';
import { eq, inArray, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { DEMO_MODELS } from '../src/config/models';
import { getDb } from '../src/db/client';
import { changeEvents, dailyMetrics, models, runs, samples } from '../src/db/schema';
import { rebuildMetrics } from '../src/server/pipeline/metrics';
import { syncModels } from '../src/server/pipeline/runner';
import { simulateHistory } from '../src/server/pipeline/simulate';

const url = process.env.DATABASE_URL;
if (url && !url.startsWith('file:')) {
  console.error(`Refusing to seed simulated data into ${url.split('?')[0]}: demo:seed only writes to a local file: database.`);
  process.exit(1);
}

const { values } = parseArgs({ options: { days: { type: 'string', default: '90' } } });
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1) throw new Error(`--days must be a positive integer, got "${values.days}"`);

const started = performance.now();
const db = getDb();
// The dev server reads the same file while we write. WAL lets its reads run alongside our writes
// (the setting persists in the file); the timeout covers the remaining write-write contention.
await db.run(sql`PRAGMA journal_mode = WAL`);
await db.run(sql`PRAGMA busy_timeout = 10000`);
await migrate(db, { migrationsFolder: 'drizzle' });

const simulated = (await db.select({ id: models.id }).from(models).where(eq(models.simulated, true))).map((m) => m.id);
const ids = [...new Set([...simulated, ...DEMO_MODELS.map((m) => m.id)])];
await db.batch([
  db.delete(changeEvents).where(inArray(changeEvents.modelId, ids)),
  db.delete(dailyMetrics).where(inArray(dailyMetrics.modelId, ids)),
  db.delete(samples).where(inArray(samples.modelId, ids)),
  db.delete(runs).where(inArray(runs.modelId, ids)),
]);
await syncModels(db, DEMO_MODELS);

const endDay = new Date().toISOString().slice(0, 10);
await simulateHistory(db, { specs: DEMO_MODELS, days, endDay });
console.log(`Generated ${days} days ending ${endDay}.`);

let total = 0;
for (const spec of DEMO_MODELS) {
  const { events } = await rebuildMetrics(db, spec.id);
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(samples).where(eq(samples.modelId, spec.id));
  total += count;
  console.log(`\n${spec.name} (${spec.id}): ${count} samples, ${events.length} events`);
  for (const e of events) {
    const change = e.kind === 'alias' ? `${String(e.detail?.servedBefore)} -> ${String(e.detail?.servedAfter)}` : `${e.direction} ${fmt(e.before)} -> ${fmt(e.after)}`;
    console.log(`  ${e.kind.padEnd(7)} ${e.metric.padEnd(13)} onset ${e.onsetDay}  detected ${e.detectedDay}  ${change}`);
  }
}

console.log(`\nSeeded ${DEMO_MODELS.length} simulated models x ${days} days = ${total} samples in ${((performance.now() - started) / 1000).toFixed(1)} s.`);

function fmt(x: number | null | undefined) {
  if (x === null || x === undefined) return '-';
  return Math.abs(x) < 1 ? x.toFixed(3) : x.toFixed(1);
}
