import 'server-only';
import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { alertDeliveries, users } from '@/db/schema';
import { site } from '@/config/site';
import { channelUrl, UNREADABLE, type AlertChannel } from '@/server/accounts/channels';
import { isEmailConfigured, sendEmail } from '@/server/email';
import { log } from '@/server/log';
import { OutboundError, postToPublicUrl } from '@/server/net';
import { emailFailure, reportError } from '@/server/ops/errors';
import { safeErrorSummary } from '@/server/safe-error';

export interface Alert {
  title: string;
  summary: string;
  facts: Array<{ label: string; value: string }>;
  /** Absolute link to the details page. */
  url: string;
}

/**
 * Webhook channels receive this JSON body (Content-Type: application/json, User-Agent: Noisefloor-Alerts):
 *
 *   {
 *     "type": "alert" | "test",
 *     "eventId": string | null,   // monitor event id; null for test alerts
 *     "title": string,
 *     "summary": string,
 *     "facts": [{ "label": string, "value": string }],
 *     "url": string,
 *     "sentAt": string            // ISO 8601
 *   }
 *
 * Any 2xx response counts as delivered. Redirects are not followed.
 */
export function webhookBody(alert: Alert, eventId: string | null, now = new Date()) {
  return { type: eventId ? 'alert' : 'test', eventId, ...alert, sentAt: now.toISOString() };
}

// Slack parses these three as control characters in mrkdwn and in the top-level `text`; left raw,
// a monitor name or provider error containing `<!channel>` would ping the whole workspace.
const slackEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// `verbatim`: without it Slack also turns plain text such as `@here` and `#general` into mentions and links
// (docs.slack.dev/messaging/formatting-message-text, "Automatic parsing").
const mrkdwn = (text: string) => ({ type: 'mrkdwn', text, verbatim: true });

export function slackBody(alert: Alert) {
  return {
    // Shown in notifications and by clients that do not render blocks.
    text: slackEscape(`${alert.title}: ${alert.summary}`),
    blocks: [
      // plain_text is never parsed for mentions, so the title needs no escaping here.
      { type: 'header', text: { type: 'plain_text', text: alert.title.slice(0, 150) } },
      { type: 'section', text: mrkdwn(slackEscape(alert.summary)) },
      ...(alert.facts.length
        ? [
            {
              type: 'section',
              // Slack accepts at most 10 fields per section.
              fields: alert.facts.slice(0, 10).map((f) => mrkdwn(`*${slackEscape(f.label)}*\n${slackEscape(f.value)}`)),
            },
          ]
        : []),
      { type: 'section', text: mrkdwn(`<${alert.url}|View details on ${site.name}>`) },
    ],
  };
}

function emailText(alert: Alert): string {
  const facts = alert.facts.map((f) => `${f.label}: ${f.value}`).join('\n');
  return [alert.summary, facts, `Details: ${alert.url}`, `You get this because the channel is set up in your ${site.name} account: ${site.url}/account`]
    .filter(Boolean)
    .join('\n\n');
}

/** Sends one alert to one channel. A delivery failure throws `OutboundError` with a reason fit to show the user. */
export async function sendToChannel(
  db: Db,
  channel: AlertChannel,
  alert: Alert,
  eventId: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (channel.kind === 'email') {
    // Re-checked at send time: the address may have changed or email may have been switched off.
    if (!isEmailConfigured()) throw new OutboundError('Email is not set up on this server.');
    const [user] = await db.select({ email: users.email, verifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, channel.userId));
    if (!user?.verifiedAt) throw new OutboundError('The account email address is not confirmed.');
    try {
      await sendEmail({ to: user.email, subject: `${site.name}: ${alert.title}`, text: emailText(alert) }, fetchImpl);
    } catch (err) {
      // The provider's reply can name internals: the user gets a fixed message, the site's owner the error's name.
      log.error('alert_email_failed', { error: safeErrorSummary(err) });
      await reportError(db, emailFailure('alert email', err));
      throw new OutboundError('The email provider did not accept the message.', { cause: err });
    }
    return;
  }

  const body = channel.kind === 'slack' ? slackBody(alert) : webhookBody(alert, eventId);
  const url = channelUrl(channel);
  if (url === null) throw new OutboundError(UNREADABLE);
  const status = await postToPublicUrl(
    url,
    { headers: { 'Content-Type': 'application/json', 'User-Agent': `${site.name}-Alerts` }, body: JSON.stringify(body) },
    fetchImpl,
  );
  if (status < 200 || status >= 300) throw new OutboundError(`The endpoint returned HTTP ${status}.`);
}

export const INTERRUPTED = 'Delivery started but did not finish.';
/** Recorded when a send stops on a fault of ours: its message could name internals, so it goes to the log only. */
const INTERNAL = 'Sending stopped because of an internal error on our side.';

/**
 * Delivers an event's alert to a channel at most once. The delivery row is claimed before sending
 * (unique per event and channel), so a retry or a concurrent worker never sends twice; if the
 * process dies mid-send, the row keeps saying so instead of being retried. Never throws for a
 * failed send: the reason is recorded on the row.
 */
export async function deliverAlert(
  db: Db,
  { eventId, channel, alert }: { eventId: string; channel: AlertChannel; alert: Alert },
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: 'sent' | 'failed' | 'skipped'; error?: string }> {
  const claimed = await db
    .insert(alertDeliveries)
    .values({ id: crypto.randomUUID(), eventId, channelId: channel.id, status: 'failed', error: INTERRUPTED, createdAt: new Date() })
    .onConflictDoNothing()
    .returning({ id: alertDeliveries.id });
  if (claimed.length === 0) return { status: 'skipped' };

  let error: string | null = null;
  try {
    await sendToChannel(db, channel, alert, eventId, fetchImpl);
  } catch (err) {
    // Only an `OutboundError` is written for the user, who sees what is recorded here.
    if (err instanceof OutboundError) error = err.message;
    else {
      log.error('alert_delivery_failed', { error: safeErrorSummary(err) });
      error = INTERNAL;
    }
  }
  await db
    .update(alertDeliveries)
    .set({ status: error ? 'failed' : 'sent', error })
    .where(and(eq(alertDeliveries.eventId, eventId), eq(alertDeliveries.channelId, channel.id)));
  return error ? { status: 'failed', error } : { status: 'sent' };
}
