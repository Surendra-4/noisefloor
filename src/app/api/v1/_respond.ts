/**
 * Shared response for the public read API. Field names are the read-model shapes in
 * `src/db/read-models.ts`; shares are fractions 0..1 and units are listed in `src/config/metrics.ts`.
 * The data changes once a day, so browsers may keep a response for five minutes and shared caches for an hour.
 */
export const CACHE_SECONDS = { browser: 300, shared: 3600 } as const;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': `public, max-age=${CACHE_SECONDS.browser}, s-maxage=${CACHE_SECONDS.shared}, stale-while-revalidate=86400`,
};

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: status === 200 ? HEADERS : { 'Access-Control-Allow-Origin': '*' } });
}
