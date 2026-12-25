import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { METRICS_TAG } from '@/app/_lib/data';

/** Hashing both sides gives equal-length buffers, so the comparison takes the same time whatever was sent. */
const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * POST /api/revalidate with `Authorization: Bearer $CRON_SECRET`: marks every public read stale
 * after the daily run, so pages and the API refresh on their next request.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'Revalidation is not configured.' }, { status: 503 });
  const sent = request.headers.get('authorization') ?? '';
  if (!timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  revalidateTag(METRICS_TAG, 'max');
  return Response.json({ revalidated: true, tag: METRICS_TAG });
}
