import { connection } from 'next/server';
import { checkCronSecret } from '@/server/cron-secret';

const noStore = { 'Cache-Control': 'no-store' };

class SelfTestError extends Error {
  override name = 'SelfTestError';
}

/**
 * GET /api/ops/self-test with `Authorization: Bearer $CRON_SECRET`: fails on purpose, to test the alarm.
 * HTTP 500 is the right answer. The error then shows in `pnpm ops:errors`, and as a message when
 * `OPS_WEBHOOK_URL` is set. Like any error it is one row with a count, and one message in six hours.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const auth = checkCronSecret(request);
  if (auth === 'unset') return Response.json({ error: 'The cron secret is not configured.' }, { status: 503, headers: noStore });
  if (auth === 'wrong') return Response.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  throw new SelfTestError('Deliberate test error from /api/ops/self-test');
}
