import { z } from 'zod';
import { getDb } from '@/db/client';
import { log } from '@/server/log';
import { recordError } from '@/server/ops/errors';
import { notifyOps } from '@/server/ops/notify';
import { clientIp, consumeRateLimit } from '@/server/rate-limit';
import { safeErrorSummary } from '@/server/safe-error';

const MAX_BODY_BYTES = 2048;
const MAX_TEXT = 200;
const HOUR = 60 * 60 * 1000;
const PER_CLIENT = { limit: 10, windowMs: HOUR };
/** For all browser reports together: anyone can make up new errors, and each would otherwise be a message. */
const NOTIFICATIONS = { limit: 1, windowMs: 6 * HOUR };

const reportSchema = z.object({ name: z.string(), message: z.string(), path: z.string().startsWith('/') });

/**
 * POST /api/client-errors: the error pages report what failed in the browser (./report.ts). Open to
 * the internet, so everything in a report is untrusted, and the answer is 204 whatever happens.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const report = fromThisSite(request.headers) ? parseReport(await readBody(request)) : null;
    if (report) await store(report, clientIp(request.headers));
  } catch (err) {
    log.error('client_error_not_recorded', { error: safeErrorSummary(err) });
  }
  return new Response(null, { status: 204 });
}

async function store({ path, summary }: { path: string; summary: string }, ip: string): Promise<void> {
  const db = getDb();
  if (!(await consumeRateLimit(db, `client-error:ip:${ip}`, PER_CLIENT))) return;
  // An error message can quote what the visitor typed, so the log line leaves it out.
  log.warn('client_error', { path });
  const due = await recordError(db, { kind: 'client', source: path, summary });
  // Fixed text: a stranger must not be able to write to the owner's chat.
  if (due && (await consumeRateLimit(db, 'client-error:notify', NOTIFICATIONS))) {
    await notifyOps("a page failed in a visitor's browser. Run pnpm ops:errors for the details.");
  }
}

/**
 * Browsers send `Origin` with every POST, and a page on another site cannot change it, nor add
 * `X-Forwarded-Host` without a preflight request, which this route does not grant.
 */
function fromThisSite(headers: Headers): boolean {
  const origin = headers.get('origin');
  const host = headers.get('x-forwarded-host')?.split(',')[0].trim() || headers.get('host');
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}

/** The body as text, or null once it passes the limit; a `Content-Length` header need not be true. */
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString('utf8');
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

function parseReport(body: string | null): { path: string; summary: string } | null {
  let json: unknown;
  try {
    json = JSON.parse(body ?? '');
  } catch {
    return null;
  }
  const { data } = reportSchema.safeParse(json);
  if (!data) return null;
  return {
    // Without the query, which can hold a token, or the ids in signed-in pages, which name one account's monitor.
    path: clean(data.path.split(/[?#]/)[0].replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '[id]')),
    summary: clean(`${data.name}: ${data.message}`),
  };
}

/** One short line without control or invisible formatting characters (it is printed in a terminal) or email addresses. */
const clean = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\S+@\S+/g, '[email]')
    .trim()
    .slice(0, MAX_TEXT);
