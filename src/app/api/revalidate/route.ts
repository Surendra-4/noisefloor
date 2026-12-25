import { revalidateTag } from 'next/cache';
import { METRICS_TAG } from '@/app/_lib/data';
import { checkCronSecret } from '@/server/cron-secret';

/**
 * POST /api/revalidate with `Authorization: Bearer $CRON_SECRET`: marks every public read stale
 * after the daily run, so pages and the API refresh on their next request.
 */
export async function POST(request: Request) {
  const auth = checkCronSecret(request);
  if (auth === 'unset') return Response.json({ error: 'Revalidation is not configured.' }, { status: 503 });
  if (auth === 'wrong') return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  revalidateTag(METRICS_TAG, 'max');
  return Response.json({ revalidated: true, tag: METRICS_TAG });
}
