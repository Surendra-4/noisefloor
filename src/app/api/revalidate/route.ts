import { revalidateTag } from 'next/cache';
import { METRICS_TAG } from '@/app/_lib/data';
import { checkCronSecret } from '@/server/cron-secret';

/**
 * POST /api/revalidate with `Authorization: Bearer $CRON_SECRET`: drops every cached public read after
 * the daily run, so the next request for a page, a text twin or the API is rendered from the new data.
 * `expire: 0` and not the `max` profile: with `max` the first request after a run is answered with the
 * copy from before the run, and on a URL fetched once a day that copy is always a day old.
 */
export async function POST(request: Request) {
  const auth = checkCronSecret(request);
  if (auth === 'unset') return Response.json({ error: 'Revalidation is not configured.' }, { status: 503 });
  if (auth === 'wrong') return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  revalidateTag(METRICS_TAG, { expire: 0 });
  return Response.json({ revalidated: true, tag: METRICS_TAG });
}
