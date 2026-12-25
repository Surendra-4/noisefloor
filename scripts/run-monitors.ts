/**
 * Monitors worker: runs every due private monitor once, then exits. Meant to be started every
 * few minutes by a scheduler; overlapping invocations are safe because each monitor is claimed
 * atomically.
 *
 * Needs the react-server export condition (`tsx --conditions=react-server`), because the server
 * modules it uses import `server-only`. Exits non-zero only when the harness itself failed; runs
 * that failed because of a provider or key are reported, not fatal.
 */
import { monitorRunConfig } from '../src/config/monitoring';
import { getDb } from '../src/db/client';
import { createMonitorComplete } from '../src/server/monitors/complete';
import { runDueMonitors } from '../src/server/monitors/worker';

const now = () => new Date();
const started = Date.now();
const summary = await runDueMonitors(getDb(), { now, complete: createMonitorComplete(now), limit: monitorRunConfig.workerBatch });

console.log(
  `monitors: ${summary.claimed} due, ${summary.complete} complete, ${summary.failed} failed, ` +
    `${summary.skipped} skipped, ${summary.events} events, ${summary.crashed.length} crashed (${((Date.now() - started) / 1000).toFixed(1)} s)`,
);
for (const c of summary.crashed) console.error(`crashed ${c.monitorId}: ${c.error}`);
if (summary.crashed.length > 0) process.exitCode = 1;
