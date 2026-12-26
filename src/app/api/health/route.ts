import { eq, max } from 'drizzle-orm';
import { connection } from 'next/server';
import { getDb } from '@/db/client';
import { runs } from '@/db/schema';
import { log } from '@/server/log';
import { safeErrorSummary } from '@/server/safe-error';

/** GET /api/health for uptime checks: reads the database on every call, so a failure here is a real outage. */
export async function GET() {
  await connection();
  try {
    const [row] = await getDb().select({ day: max(runs.day) }).from(runs).where(eq(runs.status, 'complete'));
    return Response.json({ ok: true, lastRunDay: row?.day ?? null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    // The 503 tells the uptime check; the log keeps the cause.
    log.error('health_check_failed', { error: safeErrorSummary(err) });
    return Response.json({ ok: false, error: 'Database unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
