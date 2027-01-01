import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import { site } from '@/config/site';
import type { Db } from '@/db/client';
import { changeEvents, dailyMetrics, runs, samples } from '@/db/schema';
import { log } from '@/server/log';
import { safeErrorSummary } from '@/server/safe-error';

const TIMEOUT_MS = 10_000;
/** Telegram refuses a message over 4,096 characters. */
const MAX_LENGTH = 4_000;

export interface RunSummary {
  day: string;
  /** What the run step reported: "success", "failure", "cancelled". */
  outcome: string;
  models: Array<{ modelId: string; planned: number; valid: number }>;
  /** Models whose quality figure for the day has too few valid answers to be tested. */
  insufficient: string[];
  /** Ids of the changes detected on this day. */
  events: string[];
  costUsd: number;
}

/** The day's stored results, for the owner's message after a run. Reads only. */
export async function readRunSummary(db: Db, day: string, outcome: string): Promise<RunSummary> {
  const planned = await db.select({ modelId: runs.modelId, planned: runs.plannedSamples }).from(runs).where(eq(runs.day, day));
  const counted = await db
    .select({ modelId: samples.modelId, valid: sql<number>`coalesce(sum(${samples.ok}), 0)`, cost: sql<number>`coalesce(sum(${samples.costUsd}), 0)` })
    .from(samples)
    .where(eq(samples.day, day))
    .groupBy(samples.modelId);
  const byModel = new Map(counted.map((c) => [c.modelId, c]));
  const insufficient = await db
    .selectDistinct({ modelId: dailyMetrics.modelId })
    .from(dailyMetrics)
    .where(and(eq(dailyMetrics.day, day), eq(dailyMetrics.metric, 'quality'), eq(dailyMetrics.state, 'insufficient')));
  const events = await db.select({ id: changeEvents.id }).from(changeEvents).where(eq(changeEvents.detectedDay, day));
  return {
    day,
    outcome,
    models: planned
      .map((p) => ({ modelId: p.modelId, planned: p.planned, valid: Number(byModel.get(p.modelId)?.valid ?? 0) }))
      .sort((a, b) => a.modelId.localeCompare(b.modelId)),
    insufficient: insufficient.map((r) => r.modelId).sort(),
    events: events.map((e) => e.id).sort(),
    costUsd: counted.reduce((sum, c) => sum + Number(c.cost), 0),
  };
}

const count = (n: number) => n.toLocaleString('en-US');

/** Plain text, one fact a line. Every number is one the database holds. */
export function formatRunSummary(s: RunSummary): string {
  const planned = s.models.reduce((sum, m) => sum + m.planned, 0);
  const valid = s.models.reduce((sum, m) => sum + m.valid, 0);
  const short = s.models.filter((m) => m.valid < m.planned);
  const lines = [
    `${site.name}, ${s.day} (UTC day): run ${s.outcome}`,
    s.models.length === 0 ? 'No run is stored for this day.' : `Valid answers: ${count(valid)} of ${count(planned)}, ${s.models.length} models`,
  ];
  if (short.length > 0) {
    lines.push('Short of a full day:');
    for (const m of short) lines.push(`  ${m.modelId}: ${m.valid} of ${m.planned}`);
  } else if (s.models.length > 0) {
    lines.push('Every model has a full day.');
  }
  if (s.insufficient.length > 0) lines.push(`Too few answers for a reading: ${s.insufficient.join(', ')}`);
  lines.push(s.events.length === 0 ? 'Changes flagged today: none' : `Changes flagged today: ${s.events.length}`);
  for (const id of s.events) lines.push(`  ${site.url}/changes/${id}`);
  lines.push(`API cost today: $${s.costUsd.toFixed(2)}`);
  lines.push(site.url);
  return lines.join('\n').slice(0, MAX_LENGTH);
}

/**
 * Sends one message to the owner's Telegram chat, when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`
 * are set. Never throws. The token is part of the request address, so neither the address nor an
 * error's message is ever logged. Returns whether Telegram accepted it.
 */
export async function sendTelegram(text: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    if (!res.ok) log.warn('telegram_summary_failed', { status: res.status });
    return res.ok;
  } catch (err) {
    log.warn('telegram_summary_failed', { error: safeErrorSummary(err) });
    return false;
  }
}
