import { createHash, timingSafeEqual } from 'node:crypto';

/** Hashing both sides gives equal-length buffers, so the comparison takes the same time whatever was sent. */
const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Whether a request carries `Authorization: Bearer $CRON_SECRET`: the daily run sends it to refresh the
 * site, and Vercel sends it when it invokes a cron job. 'unset' means the server has no secret configured.
 */
export function checkCronSecret(request: Request, secret = process.env.CRON_SECRET): 'ok' | 'wrong' | 'unset' {
  if (!secret) return 'unset';
  const sent = request.headers.get('authorization') ?? '';
  return timingSafeEqual(digest(sent), digest(`Bearer ${secret}`)) ? 'ok' : 'wrong';
}
