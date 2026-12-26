/** The reference Next.js gives an error thrown on the server; the server's record of it has the same one. */
export function errorDigest(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : undefined;
}

/** Tells the site about an error that an error page caught in the browser (POST /api/client-errors). */
export function reportClientError(error: unknown): void {
  // Thrown on the server: `src/instrumentation.ts` has recorded it, with its real name and place.
  if (errorDigest(error)) return;
  const { name, message } = error instanceof Error ? error : { name: 'non-error thrown', message: typeof error };
  const body = JSON.stringify({ name, message: message.slice(0, 200), path: window.location.pathname });
  // `keepalive`: the report still goes out if the visitor leaves at once. Nothing can be done if it fails.
  fetch('/api/client-errors', { method: 'POST', body, keepalive: true }).catch(() => {});
}
