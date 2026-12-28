/**
 * Uptime and freshness check: is the site healthy, and does it show the readings it should by now?
 *
 *   node scripts/ops-check.ts --site https://your-site.example [--cutoff-hour 14]
 *
 * Prints one line and exits 1 when something is wrong. It is a step of .github/workflows/monitors.yml, so
 * a failure makes GitHub email the owner. That job is scheduled hourly; GitHub started it about five times a
 * day on 26 and 27 December 2026. Node built-ins only, so it still runs when the step that installs the
 * packages has failed.
 */
import { realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const DAY_MS = 86_400_000;

/** What this check reads of a model in /api/v1/models. */
export interface Model {
  id: string;
  active: boolean;
  /** The newest day with a scored answer. `lastDay` will not do: it also counts a day on which every request failed. */
  latest: { quality: { day: string } | null };
}

/**
 * What is wrong with the models' readings, or null. At least half of the tracked models need one for the day
 * that is due: a provider or two can be down, but not most of them. Today's readings (UTC) are due from
 * `cutoffHour` on; before that yesterday's are enough. The daily run is set for 03:41 UTC, but GitHub has
 * started it up to seven hours late and a run can take over an hour, hence the default of 14:00.
 */
export function freshnessProblem(models: Model[], now: Date, cutoffHour: number): string | null {
  const due = new Date(now.getUTCHours() >= cutoffHour ? now : now.getTime() - DAY_MS).toISOString().slice(0, 10);
  // A model that was dropped stays in the list and never gets a new reading.
  const tracked = models.filter((m) => m.active);
  if (tracked.length === 0) return '/api/v1/models lists no tracked models';
  const stale = tracked.filter((m) => (m.latest.quality?.day ?? '') < due);
  if (stale.length * 2 <= tracked.length) return null;
  const names = stale.map((m) => `${m.id} (${m.latest.quality?.day ?? 'never'})`).join(', ');
  return `only ${tracked.length - stale.length} of ${tracked.length} models have readings for ${due} (UTC): check the "Daily run" workflow. Stale: ${names}`;
}

/** The body of a JSON address, tried twice. Throws the reason when neither try gave an HTTP 200. */
async function getJson(url: string): Promise<Record<string, unknown>> {
  const attempt = async () => {
    const res = await fetch(url, { headers: { 'User-Agent': 'ops-check' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  };
  try {
    return await attempt().catch(async () => {
      await sleep(10_000);
      return attempt();
    });
  } catch (error) {
    throw new Error(`${new URL(url).pathname}: ${(error as Error).message}`);
  }
}

async function problem(site: string, cutoffHour: number): Promise<string | null> {
  try {
    const health = await getJson(`${site}/api/health`);
    if (health.ok !== true) return '/api/health does not report ok';
    const { models } = (await getJson(`${site}/api/v1/models`)) as { models: Model[] };
    return freshnessProblem(models, new Date(), cutoffHour);
  } catch (error) {
    return (error as Error).message;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { site: { type: 'string' }, 'cutoff-hour': { type: 'string', default: '14' } } });
  const cutoffHour = Number(values['cutoff-hour']);
  if (!values.site || !URL.canParse(values.site) || !Number.isInteger(cutoffHour)) {
    console.error('Usage: node scripts/ops-check.ts --site https://your-site.example [--cutoff-hour 14]');
    process.exit(2);
  }
  const found = await problem(new URL(values.site).origin, cutoffHour);
  // GitHub turns a line that starts with ::error:: into an annotation on the run's page.
  console.log(found ? `${process.env.GITHUB_ACTIONS ? '::error::' : 'FAIL  '}${found}` : 'PASS  The site is healthy and its readings are current.');
  process.exitCode = found ? 1 : 0;
}
