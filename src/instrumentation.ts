import type { Instrumentation } from 'next';

const MAX_WAIT_MS = 2_000;

/**
 * Next.js calls this for every error it catches on the server: rendering, route handlers, server
 * actions and the proxy. It logs one line, stores the error and tells the owner when due. The
 * request's path and headers are left out, as they can hold tokens and addresses.
 *
 * For some errors Next.js waits for this before it answers the visitor, and the database client has
 * no time limit of its own, so it returns after two seconds at most; the work carries on.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const work = report(error, request.method, context.routePath, context.routeType).catch(notReported);
    keepAlive(work);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([work, new Promise<void>((resolve) => (timer = setTimeout(resolve, MAX_WAIT_MS)))]);
    clearTimeout(timer);
  } catch (err) {
    notReported(err);
  }
};

/** A failure to report must not become a second error. Not through the logger, which may be what failed to load. */
function notReported(err: unknown): void {
  const name = err instanceof Error ? err.name : typeof err;
  console.error(JSON.stringify({ level: 'error', event: 'request_error_not_reported', time: new Date().toISOString(), error: name }));
}

async function report(error: unknown, method: string, route: string, type: string): Promise<void> {
  // This file is also built for the edge runtime, where the database client cannot load. The block
  // form lets the bundler drop these imports there (docs/app/guides/instrumentation.md).
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const [{ log }, { safeErrorSummary }] = await Promise.all([import('@/server/log'), import('@/server/safe-error')]);
    const summary = safeErrorSummary(error);
    const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : null;
    log.error('request_error', { route, type, method, error: summary, digest });

    const [{ getDb }, { reportError }] = await Promise.all([import('@/db/client'), import('@/server/ops/errors')]);
    await reportError(getDb(), { kind: 'server', source: route, summary, digest });
  }
}

/**
 * Asks a serverless host to keep the function running until `work` is done. Next.js does not wait
 * for this hook after a rendering error, and calls it where `after()` cannot be used, so this reads
 * the same platform contract that `after()` does (docs/app/api-reference/functions/after.md).
 */
function keepAlive(work: Promise<void>): void {
  type RequestContext = { get(): { waitUntil?: (promise: Promise<unknown>) => void } | undefined };
  const platform = (globalThis as { [key: symbol]: RequestContext | undefined })[Symbol.for('@next/request-context')];
  platform?.get()?.waitUntil?.(work);
}
