/**
 * The public daily run: sends the suite to every tracked model whose provider key is set, rebuilds
 * the detector output, prunes expired auth rows and asks the site to refresh its cached pages.
 *
 *   pnpm run:daily
 *   pnpm run:daily --model openai/gpt-6.3-astra --model anthropic/claude-haiku-5-5 --reps 1
 *
 * Exits non-zero when the harness itself failed or no model could be run at all; provider errors
 * and missing keys are reported, not fatal.
 */
import { parseArgs } from 'node:util';
import { TRACKED_MODELS } from '../src/config/models';
import { runConfig } from '../src/config/monitoring';
import { site } from '../src/config/site';
import { complete } from '../src/core/providers';
import { PROVIDERS, runnerEnv, runnerKey } from '../src/core/providers/registry';
import { getDb } from '../src/db/client';
import { runs } from '../src/db/schema';
import { pruneAuthRows } from '../src/server/auth/prune';
import { reportError } from '../src/server/ops/errors';
import { rebuildMetrics } from '../src/server/pipeline/metrics';
import { runModelPasses, syncModels, type RunOutcome } from '../src/server/pipeline/runner';
import { safeErrorSummary } from '../src/server/safe-error';

const { values } = parseArgs({ options: { model: { type: 'string', multiple: true }, reps: { type: 'string' } } });
const reps = values.reps === undefined ? runConfig.repsPerItem : Number(values.reps);
if (!Number.isInteger(reps) || reps < 1) throw new Error(`--reps must be a positive integer, got "${values.reps}"`);
const unknown = (values.model ?? []).filter((id) => !TRACKED_MODELS.some((m) => m.id === id));
if (unknown.length > 0) throw new Error(`Not a tracked model: ${unknown.join(', ')}`);
const selected = values.model ? TRACKED_MODELS.filter((m) => values.model!.includes(m.id)) : TRACKED_MODELS;
// A run narrowed by flags is an operator's manual run, not the scheduled one.
const trigger = values.model || values.reps ? 'manual' : 'schedule';

const db = getDb();
const day = new Date().toISOString().slice(0, 10);
let harnessFailed = false;
const reports: Array<Promise<void>> = [];
// Logs are public in CI: print only a safe summary, never an error's message (see safeErrorSummary).
const fail = (what: string, error: unknown) => {
  harnessFailed = true;
  const summary = safeErrorSummary(error);
  console.error(`${what}: ${summary}`);
  reports.push(reportError(db, { kind: 'job', source: 'daily-run', summary }));
};
// What the try blocks below do not cover, e.g. no database.
process.on('uncaughtException', async (error) => {
  fail('Daily run crashed', error);
  await Promise.all(reports);
  process.exit(1);
});

await syncModels(db, TRACKED_MODELS);

const lines = new Map<string, string>();
const jobs: Array<Promise<RunOutcome | null>> = selected.map(async (spec) => {
  const info = PROVIDERS[spec.provider];
  const apiKey = runnerKey(info);
  if (apiKey === undefined) {
    lines.set(spec.id, `skipped: ${runnerEnv(info).join(' or ')} is not set`);
    return null;
  }
  try {
    return await runModelPasses(db, { spec, complete, apiKey, day, reps, trigger, harnessRef: process.env.GITHUB_SHA ?? null });
  } catch (error) {
    fail(`Run failed for ${spec.id}`, error);
    lines.set(spec.id, 'harness error (see above)');
    return null;
  }
});
const outcomes = (await Promise.all(jobs)).filter((o) => o !== null);

const created = new Map<string, string[]>();
const withData = await db.selectDistinct({ modelId: runs.modelId }).from(runs);
for (const { modelId } of withData) {
  try {
    created.set(modelId, (await rebuildMetrics(db, modelId)).created);
  } catch (error) {
    fail(`Metric rebuild failed for ${modelId}`, error);
  }
}

try {
  await pruneAuthRows(db);
} catch (error) {
  fail('Pruning auth rows failed', error);
}

const secret = process.env.CRON_SECRET;
if (secret) {
  // Pages refresh on their own schedule anyway, so a failed revalidation is logged, not fatal.
  try {
    const res = await fetch(`${site.url}/api/revalidate`, { method: 'POST', headers: { Authorization: `Bearer ${secret}` } });
    if (!res.ok) console.warn(`Revalidation returned HTTP ${res.status}`);
  } catch (error) {
    console.warn(`Revalidation request failed: ${safeErrorSummary(error)}`);
  }
}

for (const o of outcomes) {
  const pass = o.passRate === null ? '-' : `${(o.passRate * 100).toFixed(1)}%`;
  const events = created.get(o.modelId) ?? [];
  lines.set(
    o.modelId,
    `planned ${o.planned}, sent ${o.sent}, ok ${o.ok}, errors ${o.errors}, quality pass ${pass}, new events ${events.length}${events.length ? ` (${events.join(', ')})` : ''}${o.stopped ? `; stopped early: ${o.stopped}` : ''}`,
  );
  // A dead key or model id leaves the job green, so this is what tells the owner. `stopped` never quotes the provider.
  if (o.stopped) reports.push(reportError(db, { kind: 'job', source: 'daily-run', summary: `${o.modelId}: ${o.stopped}` }));
}
console.log(`\nDaily run ${day} (${reps} reps per item)`);
for (const spec of selected) console.log(`  ${spec.id.padEnd(32)} ${lines.get(spec.id)}`);

await Promise.all(reports);
if (outcomes.length === 0) {
  console.error('\nNo model could be run (see above).');
  process.exit(1);
}
if (harnessFailed) process.exit(1);
