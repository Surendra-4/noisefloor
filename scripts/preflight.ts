/**
 * Deployment check. Run it before and after deploying; it never prints a secret.
 *
 *   pnpm preflight                                   configuration only, costs nothing
 *   pnpm preflight --env-file .env.production.local  check another set of variables
 *   pnpm preflight --site https://your-site.example  also check the deployed site's API routes
 *   pnpm preflight --live                            also send ONE tiny request per tracked model that has a key
 *
 * Without --env-file it reads .env.local and .env, like `next dev`; variables already set in the
 * shell win. Exits 1 if any line is FAIL.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    'env-file': { type: 'string' },
    live: { type: 'boolean', default: false },
    site: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (args.help) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}

// Load env files before importing app modules: src/config reads process.env at import time.
const envFiles = args['env-file'] ? [args['env-file']] : ['.env.local', '.env'];
const loaded: string[] = [];
for (const file of envFiles) {
  try {
    process.loadEnvFile(file);
    loaded.push(file);
  } catch (error) {
    // The default files are optional; which ones were read is printed below.
    if (args['env-file']) {
      console.error(`Cannot read ${file}: ${(error as Error).message}`);
      process.exit(1);
    }
  }
}

const { createClient } = await import('@libsql/client');
const { TRACKED_MODELS } = await import('../src/config/models');
const { PROVIDERS, runnerEnv, runnerKey } = await import('../src/core/providers/registry');

type Status = 'PASS' | 'FAIL' | 'WARN' | 'SKIP';
let failures = 0;
function report(status: Status, check: string, detail = '') {
  if (status === 'FAIL') failures++;
  console.log(`${status.padEnd(4)}  ${check}${detail ? ` — ${detail}` : ''}`);
}
const section = (title: string) => console.log(`\n${title}`);

const env = (name: string) => process.env[name]?.trim() || undefined;
const dbUrl = env('DATABASE_URL') ?? 'file:.data/local.db';
const remote = !dbUrl.startsWith('file:');

console.log(`Noisefloor preflight (${remote ? 'remote database: production checks' : 'local database: development checks'})`);
console.log(`Env files read: ${loaded.length ? loaded.join(', ') : 'none'} (shell variables take precedence)`);

// ── Runtime ─────────────────────────────────────────────────────────────
section('Runtime');
{
  const want = Number.parseInt(readFileSync('.nvmrc', 'utf8'), 10);
  const have = Number.parseInt(process.versions.node, 10);
  if (have < 22) report('FAIL', `Node ${process.versions.node}`, `needs ${want}.x (Vercel and the workflows use ${want})`);
  else if (have !== want) report('WARN', `Node ${process.versions.node}`, `Vercel and the workflows use ${want}.x; use it locally too (nvm use)`);
  else report('PASS', `Node ${process.versions.node}`);
}

// ── Secrets ─────────────────────────────────────────────────────────────
section('Secrets');
{
  const raw = env('ENCRYPTION_KEY');
  if (!raw) {
    report('FAIL', 'ENCRYPTION_KEY', 'not set. Generate: openssl rand -base64 32');
  } else {
    const bytes = Buffer.from(raw, 'base64');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || bytes.length !== 32) {
      report('FAIL', 'ENCRYPTION_KEY', `must be 32 bytes as base64 (decodes to ${bytes.length} bytes). Generate: openssl rand -base64 32`);
    } else if (bytes.every((b) => b === 0)) {
      report(remote ? 'FAIL' : 'WARN', 'ENCRYPTION_KEY', 'is the all-zero placeholder from CI; generate a real one');
    } else {
      report('PASS', 'ENCRYPTION_KEY', 'decodes to 32 bytes');
    }
  }

  const cron = env('CRON_SECRET');
  if (!cron) report(remote ? 'FAIL' : 'SKIP', 'CRON_SECRET', remote ? 'not set. Generate: openssl rand -hex 32' : 'not set (only needed in production)');
  else if (cron.length < 32) report('FAIL', 'CRON_SECRET', `${cron.length} characters; use at least 32. Generate: openssl rand -hex 32`);
  else report('PASS', 'CRON_SECRET', `${cron.length} characters`);

  if (env('ALLOW_MOCK_PROVIDER')) {
    report(remote ? 'FAIL' : 'PASS', 'ALLOW_MOCK_PROVIDER', remote ? 'set while the database is remote: unset it in production' : 'set (development only)');
  } else {
    report('PASS', 'ALLOW_MOCK_PROVIDER', 'not set');
  }
}

// ── Site URL ────────────────────────────────────────────────────────────
section('Site');
{
  const raw = env('NEXT_PUBLIC_SITE_URL');
  let url: URL | null = null;
  try {
    url = raw ? new URL(raw) : null;
  } catch {
    url = null;
  }
  if (!raw) report(remote ? 'FAIL' : 'SKIP', 'NEXT_PUBLIC_SITE_URL', remote ? 'not set' : 'not set; defaults to http://localhost:3000');
  else if (!url || !/^https?:$/.test(url.protocol)) report('FAIL', 'NEXT_PUBLIC_SITE_URL', `"${raw}" is not an http(s) URL`);
  else if (url.pathname !== '/' || url.search || url.hash) report('FAIL', 'NEXT_PUBLIC_SITE_URL', `must be an origin only, like ${url.origin}`);
  else if (remote && url.protocol !== 'https:') report('FAIL', 'NEXT_PUBLIC_SITE_URL', `${url.origin} must use https in production`);
  else if (remote && /localhost|127\.0\.0\.1/.test(url.hostname)) report('FAIL', 'NEXT_PUBLIC_SITE_URL', 'points at localhost while the database is remote');
  else report('PASS', 'NEXT_PUBLIC_SITE_URL', url.origin);
}

// ── Email ───────────────────────────────────────────────────────────────
section('Email');
{
  const key = env('RESEND_API_KEY');
  const from = env('EMAIL_FROM');
  if (!key && !from) {
    report('SKIP', 'Email', 'not configured: sign-up skips email confirmation, password reset is off, alerts go to Slack/webhook channels only');
  } else if (!key || !from) {
    report('FAIL', 'Email', `${key ? 'EMAIL_FROM' : 'RESEND_API_KEY'} is missing; set both or neither`);
  } else if (!/^[^<>]*<[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>$|^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(from)) {
    report('FAIL', 'EMAIL_FROM', 'must look like "Noisefloor <alerts@your-domain.com>" or alerts@your-domain.com');
  } else {
    report('PASS', 'Email', `Resend, from ${from.replace(/^.*<|>$/g, '')}`);
  }
}

// ── Database ────────────────────────────────────────────────────────────
section('Database');
{
  const where = remote ? dbUrl.replace(/\?.*$/, '') : dbUrl;
  if (remote && !/^(libsql|https|wss?):\/\//.test(dbUrl)) report('FAIL', 'DATABASE_URL', `unexpected scheme in ${where}; Turso URLs start with libsql://`);
  if (remote && !env('DATABASE_AUTH_TOKEN')) report('FAIL', 'DATABASE_AUTH_TOKEN', 'not set; Turso needs a token (turso db tokens create <db>)');

  const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as { entries: Array<{ tag: string; when: number }> };
  const client = createClient({ url: dbUrl, authToken: env('DATABASE_AUTH_TOKEN') });
  try {
    await client.execute('select 1');
    report('PASS', 'Database reachable', where);
    const table = await client.execute("select name from sqlite_master where type = 'table' and name = '__drizzle_migrations'");
    if (table.rows.length === 0) {
      report('FAIL', 'Migrations', `none applied (${journal.entries.length} in drizzle/). Run: pnpm db:migrate`);
    } else {
      // Drizzle applies every journal entry newer than the last recorded created_at.
      const last = await client.execute('select max(created_at) as at from __drizzle_migrations');
      const lastAt = Number(last.rows[0]?.at ?? 0);
      const pending = journal.entries.filter((e) => e.when > lastAt).map((e) => e.tag);
      if (pending.length) report('FAIL', 'Migrations', `${pending.length} pending (${pending.join(', ')}). Run: pnpm db:migrate`);
      else report('PASS', 'Migrations', `all ${journal.entries.length} applied`);
    }
  } catch (error) {
    report('FAIL', 'Database reachable', `${where}: ${redact((error as Error).message)}`);
  } finally {
    client.close();
  }
}

// ── Tracked models ──────────────────────────────────────────────────────
section('Tracked models (keys used by the daily workflow)');
const runnable = TRACKED_MODELS.filter((m) => runnerKey(PROVIDERS[m.provider]) !== undefined);
for (const m of TRACKED_MODELS) {
  const info = PROVIDERS[m.provider];
  if (info.anonymous) report('PASS', m.id, 'no key needed');
  else if (runnerKey(info)) report('PASS', m.id, `${runnerEnv(info).join(' and ')} set`);
  else report('SKIP', m.id, `${runnerEnv(info).join(' or ')} not set; the daily run skips this model`);
}
if (runnable.length === 0) {
  report('WARN', 'Provider keys', 'none set here. Fine for Vercel (it does not call models); the daily workflow needs at least one or it exits 1');
}

// ── Live model check (opt-in, costs a few tokens) ───────────────────────
section('Live model check');
if (!args.live) {
  report('SKIP', 'Live model check', 'pass --live to send one tiny request per model that can run');
} else if (runnable.length === 0) {
  report('SKIP', 'Live model check', 'no provider keys set');
} else {
  const { complete } = await import('../src/core/providers');
  const MAX_OUT = 32;
  const prompt = 'Reply with the single word OK.';
  // Generous input estimate: the prompt plus each provider's message framing.
  const IN_TOKENS = 40;
  const worst = runnable.reduce((sum, m) => sum + (m.pricing ? (IN_TOKENS * m.pricing.inputPerMTok + MAX_OUT * m.pricing.outputPerMTok) / 1e6 : 0), 0);
  console.log(
    `Sending 1 request to each of ${runnable.length} models (up to ${MAX_OUT} output tokens each, retried at most twice on rate limits or outages).\n` +
      `Worst case at list prices: $${worst.toFixed(4)} in total${runnable.some((m) => !m.pricing) ? ', plus models with no list price' : ''}.`,
  );
  await Promise.all(
    runnable.map(async (m) => {
      const apiKey = runnerKey(PROVIDERS[m.provider])!;
      const r = await complete({ provider: m.provider, apiModel: m.apiModel, apiKey, prompt, maxOutputTokens: MAX_OUT, timeoutMs: 60_000, extraBody: m.extraBody });
      if (r.ok) {
        const said = JSON.stringify(r.text.trim().slice(0, 60));
        report(
          'PASS',
          m.id,
          `replied ${said} in ${Math.round(r.latencyMs)} ms, tokens in/out ${r.inputTokens ?? '?'}/${r.outputTokens ?? '?'}, served ${r.servedModel ?? 'unknown'}`,
        );
      } else {
        const hint = r.error.kind === 'auth' ? ' (check the key)' : r.error.kind === 'not_found' ? ` (check the model id "${m.apiModel}" in src/config/models.ts)` : '';
        report('FAIL', m.id, `${r.error.kind}${r.error.httpStatus ? ` HTTP ${r.error.httpStatus}` : ''}: ${redact(r.error.message, apiKey)}${hint}`);
      }
    }),
  );
}

// ── Deployed site (opt-in) ──────────────────────────────────────────────
section('Deployed site');
if (!args.site) {
  report('SKIP', 'Deployed site', 'pass --site https://your-domain to check /api/health and /api/revalidate');
} else {
  const origin = args.site.replace(/\/+$/, '');
  const call = async (path: string, init?: RequestInit) => {
    try {
      return await fetch(`${origin}${path}`, { ...init, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      return error as Error;
    }
  };

  const health = await call('/api/health');
  if (health instanceof Error) report('FAIL', 'GET /api/health', health.message);
  else if (!health.ok) report('FAIL', 'GET /api/health', `HTTP ${health.status}`);
  else {
    const body = (await health.json().catch(() => ({}))) as { lastRunDay?: string | null };
    report('PASS', 'GET /api/health', `HTTP ${health.status}, database reachable from the site`);
    // A stale board is how a disabled or failing daily workflow shows up.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    if (!body.lastRunDay) report('WARN', 'Last completed daily run', 'none yet: run the "Daily run" workflow once (DEPLOY.md step 9)');
    else if (body.lastRunDay < yesterday) report('WARN', 'Last completed daily run', `${body.lastRunDay}: check the Actions tab; the schedule may be disabled or failing`);
    else report('PASS', 'Last completed daily run', body.lastRunDay);
  }

  const bad = await call('/api/revalidate', { method: 'POST', headers: { Authorization: 'Bearer preflight-wrong-secret' } });
  if (bad instanceof Error) report('FAIL', 'POST /api/revalidate (wrong secret)', bad.message);
  else if (bad.status === 401 || bad.status === 403) report('PASS', 'POST /api/revalidate (wrong secret)', `rejected with HTTP ${bad.status}`);
  else if (bad.status === 503) report('FAIL', 'POST /api/revalidate', 'HTTP 503: CRON_SECRET is not set in the Vercel project (then redeploy)');
  else report('FAIL', 'POST /api/revalidate (wrong secret)', `expected 401 or 403, got HTTP ${bad.status}`);

  const secret = env('CRON_SECRET');
  if (!secret) {
    report('SKIP', 'POST /api/revalidate (right secret)', 'CRON_SECRET not set here');
  } else {
    const good = await call('/api/revalidate', { method: 'POST', headers: { Authorization: `Bearer ${secret}` } });
    if (good instanceof Error) report('FAIL', 'POST /api/revalidate (right secret)', good.message);
    else if (good.ok) report('PASS', 'POST /api/revalidate (right secret)', `HTTP ${good.status}; cached pages will refresh`);
    else report('FAIL', 'POST /api/revalidate (right secret)', `HTTP ${good.status}; is CRON_SECRET the same in Vercel and here?`);
  }
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nNo failures.');
process.exit(failures ? 1 : 0);

/** Provider and driver messages can echo part of a key; strip anything key-shaped. */
function redact(message: string, ...secrets: string[]): string {
  let out = message;
  for (const s of secrets) if (s) out = out.split(s).join('[redacted]');
  return out.replace(/\b(sk|re|xai|gsk|AIza)[-_A-Za-z0-9]{8,}/g, '[redacted]').replace(/(authToken|token)=[^&\s]+/gi, '$1=[redacted]');
}
