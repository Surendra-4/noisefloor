/**
 * Smoke test of a deployed site: reads its public addresses and checks what a visitor, a crawler and
 * an API client depend on. It only reads; the one POST carries no secret and must be refused.
 *
 *   node scripts/smoke.ts --site https://your-site.example
 *
 * Prints one PASS or FAIL line per check and exits 1 if anything failed.
 * .github/workflows/smoke.yml runs it after each deployment with nothing installed, so this file may
 * import Node built-ins only and must stay plain enough for Node to strip its types.
 */
import { realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** Repeats `site.name` from src/config/site.ts, which this file cannot import; the test keeps them equal. */
export const SITE_NAME = 'Noisefloor';

const CONCURRENCY = 4;
const TIMEOUT_MS = 30_000;
const RETRY_AFTER_MS = 3_000;
const SHARE_IMAGES = 5;

// ── Reading a page (pure; tested in smoke.test.ts) ──────────────────────

const decode = (text: string) =>
  text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replace(/&#x27;|&#39;|&apos;/g, "'").replaceAll('&amp;', '&');

/** The addresses in a sitemap. Throws when it is not a complete `<urlset>` with one valid address per entry. */
export function sitemapUrls(xml: string): string[] {
  const body = /<urlset\b[^>]*>([\s\S]*)<\/urlset>\s*$/.exec(xml)?.[1];
  if (body === undefined) throw new Error('not a complete <urlset> document');
  const entries = [...body.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  if (entries.length === 0) throw new Error('lists no pages');
  return entries.map((entry) => {
    const locs = [...entry.matchAll(/<loc>([\s\S]*?)<\/loc>/g)];
    if (locs.length !== 1) throw new Error(`an entry has ${locs.length} addresses`);
    return new URL(decode(locs[0][1].trim())).href;
  });
}

/** True when a group of robots.txt disallows the whole site. */
export function robotsBlocksSite(txt: string): boolean {
  return /^[ \t]*disallow:[ \t]*\/\*?[ \t]*(#.*)?\r?$/im.test(txt);
}

function attributes(head: string, tag: string): Record<string, string>[] {
  return [...head.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))].map(([, inner]) =>
    Object.fromEntries([...inner.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(([, name, value]) => [name.toLowerCase(), decode(value)])),
  );
}

/** The `<head>` without its scripts, whose text could look like tags. */
const headOf = (html: string) => (/<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '').replace(/<script\b[\s\S]*?<\/script>/gi, '');

export function shareImage(html: string): string | undefined {
  return attributes(headOf(html), 'meta').find((m) => m.property === 'og:image')?.content;
}

/** What is wrong with a page that search engines are asked to index; empty when nothing is. */
export function pageProblems(html: string, url: string): string[] {
  const problems: string[] = [];
  const head = headOf(html);
  const metas = attributes(head, 'meta');

  if (!/<title\b[^>]*>\s*[^<\s]/i.test(head)) problems.push('no title');
  if (!metas.some((m) => m.name === 'description' && m.content?.trim())) problems.push('no meta description');

  const canonicals = attributes(head, 'link').filter((l) => l.rel === 'canonical');
  if (canonicals.length !== 1) problems.push(`${canonicals.length} canonical links`);
  else if (!URL.canParse(canonicals[0].href) || new URL(canonicals[0].href).href !== new URL(url).href) {
    problems.push(`canonical link is ${canonicals[0].href}`);
  }

  // Next.js can add this tag outside the head when a page fails while it streams, so search the whole page.
  if (attributes(html, 'meta').some((m) => /^(robots|googlebot|bingbot)$/i.test(m.name ?? '') && /noindex|none/i.test(m.content ?? ''))) {
    problems.push('noindex');
  }

  const blocks = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  let described = false;
  for (const block of blocks) {
    try {
      const data = JSON.parse(block) as Record<string, unknown>;
      // One block may describe several things in an "@graph"; then each of them carries its own type.
      const things = (Array.isArray(data['@graph']) ? data['@graph'] : [data]) as Record<string, unknown>[];
      if (data['@context'] && things.length > 0 && things.every((thing) => thing['@type'])) described = true;
    } catch {
      problems.push('a JSON-LD block does not parse');
    }
  }
  if (!described) problems.push('no JSON-LD block with @context and @type');
  return problems;
}

// ── Checks against the site ─────────────────────────────────────────────

interface Reply {
  status: number;
  type: string;
  headers: Headers;
  body: string;
  bytes: number;
}

/** One request, repeated once after a pause if there was no answer, a 429 or a server error. */
async function request(url: string, init?: RequestInit): Promise<Reply> {
  const attempt = async (): Promise<Reply> => {
    const res = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { 'User-Agent': 'smoke-test' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const buffer = await res.arrayBuffer();
    return { status: res.status, type: res.headers.get('content-type') ?? '', headers: res.headers, body: new TextDecoder().decode(buffer), bytes: buffer.byteLength };
  };
  const first = await attempt().catch(() => null);
  if (first && first.status !== 429 && first.status < 500) return first;
  await sleep(RETRY_AFTER_MS);
  return attempt();
}

async function run(site: string): Promise<number> {
  let failures = 0;
  /** `test` returns what is wrong, if anything; a thrown error (no answer, unreadable reply) also fails the check. */
  const check = async (name: string, test: () => Promise<string | false | undefined>) => {
    let problem: string | false | undefined;
    try {
      problem = await test();
    } catch (error) {
      const { message, cause } = error as Error;
      problem = cause instanceof Error ? `${message}: ${cause.message}` : message;
    }
    if (problem) failures++;
    console.log(problem ? `FAIL  ${name}: ${problem}` : `PASS  ${name}`);
  };
  const get = (path: string, init?: RequestInit) => request(new URL(path, site).href, init);
  const wrongStatus = (reply: Reply, wanted: number) => reply.status !== wanted && `HTTP ${reply.status}, expected ${wanted}`;

  for (const path of ['/', '/models', '/changes', '/methodology']) {
    await check(`${path} answers`, async () => {
      const reply = await get(path);
      return wrongStatus(reply, 200) || (!reply.body.includes(SITE_NAME) && 'the page does not name the site');
    });
  }

  await check('a wrong address gets the not-found page', async () => {
    const reply = await get('/no-such-page-smoke-test');
    return wrongStatus(reply, 404) || (!/<title\b[^>]*>[^<]*not found/i.test(reply.body) && "HTTP 404 without the site's own not-found page");
  });

  await check('security headers', async () => {
    const { headers } = await get('/');
    const missing = ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options'].filter((h) => !headers.get(h));
    return missing.length > 0 && `missing ${missing.join(', ')}`;
  });

  await check('/robots.txt', async () => {
    const reply = await get('/robots.txt');
    return (
      wrongStatus(reply, 200) ||
      (robotsBlocksSite(reply.body) && 'blocks the whole site') ||
      (!reply.body.includes(`Sitemap: ${new URL('/sitemap.xml', site).href}`) && 'does not name the sitemap')
    );
  });

  let pages: string[] = [];
  await check('/sitemap.xml', async () => {
    const reply = await get('/sitemap.xml');
    if (reply.status !== 200) return wrongStatus(reply, 200);
    pages = sitemapUrls(reply.body);
    const foreign = pages.filter((url) => new URL(url).origin !== new URL(site).origin);
    return foreign.length > 0 && `${foreign.length} addresses are on another site, such as ${foreign[0]}`;
  });

  const images = new Set<string>();
  const queue = [...pages];
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const page = url;
      await check(`${new URL(page).pathname} head and structured data`, async () => {
        const reply = await request(page);
        if (reply.status !== 200) return wrongStatus(reply, 200);
        const image = shareImage(reply.body);
        if (image) images.add(image);
        const problems = pageProblems(reply.body, page);
        if (/noindex|none/i.test(reply.headers.get('x-robots-tag') ?? '')) problems.push('noindex header');
        return problems.join(', ');
      });
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // Spread over the list, so the sample holds more than one kind of page.
  const all = [...images].sort();
  const step = Math.max(1, Math.floor(all.length / SHARE_IMAGES));
  const sample = all.filter((_, i) => i % step === 0).slice(0, SHARE_IMAGES);
  await check('pages name share images', async () => sample.length === 0 && 'no page has an og:image');
  for (const url of sample) {
    await check(`share image ${new URL(url).pathname}`, async () => {
      const reply = await request(url);
      return wrongStatus(reply, 200) || (!(reply.type.startsWith('image/') && reply.bytes > 0) && `${reply.bytes} bytes of ${reply.type || 'no type'}`);
    });
  }

  for (const [path, type] of [
    ['/llms.txt', 'text/plain'],
    ['/models.md', 'text/markdown'],
    ['/pricing.md', 'text/markdown'],
    ['/changes.xml', 'application/atom+xml'],
  ]) {
    await check(path, async () => {
      const reply = await get(path);
      return wrongStatus(reply, 200) || (!reply.type.startsWith(type) && `served as ${reply.type}, expected ${type}`);
    });
  }

  await check('/api/health', async () => {
    const reply = await get('/api/health');
    return wrongStatus(reply, 200) || (JSON.parse(reply.body).ok !== true && 'does not report ok');
  });
  await check('/api/v1/models', async () => {
    const reply = await get('/api/v1/models');
    return wrongStatus(reply, 200) || (!(JSON.parse(reply.body).models?.length > 0) && 'lists no models');
  });

  for (const [path, target] of [
    ['/account', '/login'],
    ['/monitors', '/private-monitors'],
  ]) {
    await check(`${path} sends a signed-out visitor to ${target}`, async () => {
      const reply = await get(path);
      const location = reply.headers.get('location');
      if (reply.status < 300 || reply.status > 399 || !location) return `HTTP ${reply.status} and no redirect`;
      const { pathname } = new URL(location, site);
      return pathname !== target && `redirects to ${pathname}`;
    });
  }

  await check('/api/cron/daily-run refuses a caller without the secret', async () => wrongStatus(await get('/api/cron/daily-run'), 401));
  await check('POST /api/revalidate refuses a caller without the secret', async () => wrongStatus(await get('/api/revalidate', { method: 'POST' }), 401));

  console.log(failures ? `\n${failures} check(s) failed on ${site}` : `\nAll checks passed on ${site}`);
  return failures;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { site } = parseArgs({ options: { site: { type: 'string' } } }).values;
  if (!site || !URL.canParse(site)) {
    console.error('Usage: node scripts/smoke.ts --site https://your-site.example');
    process.exit(2);
  }
  // `process.exitCode`, not `process.exit()`: the last lines still have to reach a piped stdout.
  process.exitCode = (await run(new URL(site).origin)) ? 1 : 0;
}
