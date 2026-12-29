import 'server-only';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { alertChannels, alertDeliveries } from '@/db/schema';
import type { ChannelKind } from '@/server/accounts/channels';
import { INTERRUPTED } from './deliver';

/*
 * The alerts that did not arrive, for the pages to say so. One `alert_deliveries` row stands for one
 * event sent to one channel. Nothing here reads a channel's address.
 */

export interface DeliveryFailure {
  /** When the delivery was attempted, epoch ms. */
  at: number;
  /** What went wrong, as a sentence. */
  reason: string;
}

export interface FailedDelivery extends DeliveryFailure {
  channelId: string;
  channelKind: ChannelKind;
  channelLabel: string;
}

/** A delivery is recorded as "did not finish" before it is sent, so a row this young may still be on its way. */
const SENDING_MS = 60_000;
const settled = (now: Date) =>
  or(isNull(alertDeliveries.error), ne(alertDeliveries.error, INTERRUPTED), lte(alertDeliveries.createdAt, new Date(now.getTime() - SENDING_MS)));

/** The recorded reason, fit to show: the resolver's message names the address's host. */
const shownReason = (error: string | null) =>
  error === null ? 'No reason was recorded.' : error.startsWith('Could not resolve ') ? 'The host name of the address could not be found.' : error;

/** The failed deliveries of these events, by event id. The caller has checked that the events are the user's. */
export async function failedDeliveries(db: Db, eventIds: string[], now = new Date()): Promise<Map<string, FailedDelivery[]>> {
  const byEvent = new Map<string, FailedDelivery[]>();
  if (eventIds.length === 0) return byEvent;
  const rows = await db
    .select({
      eventId: alertDeliveries.eventId,
      channelId: alertChannels.id,
      channelKind: alertChannels.kind,
      channelLabel: alertChannels.label,
      createdAt: alertDeliveries.createdAt,
      error: alertDeliveries.error,
    })
    .from(alertDeliveries)
    .innerJoin(alertChannels, eq(alertChannels.id, alertDeliveries.channelId))
    .where(and(inArray(alertDeliveries.eventId, eventIds), eq(alertDeliveries.status, 'failed'), settled(now)))
    .orderBy(asc(alertChannels.createdAt), asc(alertChannels.id));
  for (const { eventId, createdAt, error, ...channel } of rows) {
    const list = byEvent.get(eventId) ?? [];
    list.push({ ...channel, at: createdAt.getTime(), reason: shownReason(error) });
    byEvent.set(eventId, list);
  }
  return byEvent;
}

/** For each of the user's channels whose newest alert did not arrive, when and why, by channel id. */
export async function lastDeliveryFailures(db: Db, userId: string, now = new Date()): Promise<Map<string, DeliveryFailure>> {
  const channels = await db.select({ id: alertChannels.id }).from(alertChannels).where(eq(alertChannels.userId, userId));
  const failures = new Map<string, DeliveryFailure>();
  // A user has at most planLimits.alertChannels channels, so one small query each is cheap.
  await Promise.all(
    channels.map(async ({ id }) => {
      const [newest] = await db
        .select({ status: alertDeliveries.status, createdAt: alertDeliveries.createdAt, error: alertDeliveries.error })
        .from(alertDeliveries)
        .where(and(eq(alertDeliveries.channelId, id), settled(now)))
        // Two events of one run are sent at once: of two equally new rows, the failed one is shown.
        .orderBy(desc(alertDeliveries.createdAt), asc(alertDeliveries.status))
        .limit(1);
      if (newest?.status === 'failed') failures.set(id, { at: newest.createdAt.getTime(), reason: shownReason(newest.error) });
    }),
  );
  return failures;
}
