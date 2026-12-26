import 'server-only';
import { and, asc, eq, notInArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { alertChannels, users } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { isEmailConfigured } from '@/server/email';
import { log } from '@/server/log';
import { assertPublicHttpsUrl, OutboundError } from '@/server/net';
import { UserError } from './result';

export type ChannelKind = (typeof alertChannels.$inferSelect)['kind'];
/** A stored channel. Its `target` is encrypted: read it with `channelUrl`. */
export type AlertChannel = typeof alertChannels.$inferSelect;

export interface ChannelSummary {
  id: string;
  kind: ChannelKind;
  label: string;
  /**
   * Where alerts go, safe to display: the email address, or the URL's host. Slack and webhook URLs
   * carry their own credentials, so the full URL is never sent back to the browser.
   */
  destination: string;
  createdAt: Date;
}

export type NewChannel = { kind: 'email' } | { kind: 'slack' | 'webhook'; url: string; label: string };

/**
 * A problem with the channel's URL: a `UserError` that names the form field it belongs to, so the
 * action can report it on the URL field (marked invalid and described by the message) rather than
 * above the form.
 */
export class ChannelUrlError extends UserError {
  override readonly field = 'url';
}

const AT_LIMIT = `You can have up to ${planLimits.alertChannels} alert channels. Delete one first.`;
const DUPLICATE = 'You already have this channel.';
/** Shown, and recorded on a failed alert, when a channel's URL cannot be decrypted. */
export const UNREADABLE = 'The saved address cannot be read. Delete this channel and add it again.';

/**
 * The URL a channel posts to: '' for email, null when it cannot be decrypted (stored under another
 * ENCRYPTION_KEY, or damaged). The one place a target is decrypted, so one bad row stays one
 * undeliverable channel and never stops a monitors run or the account page.
 */
export function channelUrl({ target }: Pick<AlertChannel, 'target'>): string | null {
  if (target === '') return '';
  try {
    return decryptSecret(target);
  } catch {
    log.error('alert_channel_unreadable');
    return null;
  }
}

export async function addChannel(db: Db, userId: string, input: NewChannel): Promise<ChannelSummary> {
  let url = '';
  let label: string;
  if (input.kind === 'email') {
    // Only the account's own confirmed address, so the product cannot be used to mail strangers.
    if (!isEmailConfigured()) throw new UserError('Email alerts are unavailable because email is not set up on this server.');
    const [user] = await db.select({ email: users.email, verifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
    if (!user.verifiedAt) throw new UserError('Confirm your email address before adding email alerts.');
    label = user.email;
  } else {
    const parsed = await assertUrlFor(input.kind, input.url);
    url = parsed.href;
    label = input.label || (input.kind === 'slack' ? 'Slack' : parsed.hostname);
  }

  const row = { id: crypto.randomUUID(), userId, kind: input.kind, target: url && encryptSecret(url), label, createdAt: new Date() };
  // The same URL encrypts differently each time, so SQL cannot spot a duplicate: the channels are compared here.
  // The INSERT goes through only while the user has no channel besides the ones compared, so parallel requests
  // cannot exceed the limit or add the same destination twice. If one got in between, compare again.
  for (;;) {
    const existing = await db
      .select({ id: alertChannels.id, kind: alertChannels.kind, target: alertChannels.target })
      .from(alertChannels)
      .where(eq(alertChannels.userId, userId));
    if (existing.length >= planLimits.alertChannels) throw new UserError(AT_LIMIT);
    if (existing.some((c) => c.kind === input.kind && channelUrl(c) === url)) throw new UserError(DUPLICATE);
    const compared = existing.map((c) => c.id);
    const inserted = await db.run(sql`
      INSERT INTO alert_channels (id, user_id, kind, target, label, created_at)
      SELECT ${row.id}, ${userId}, ${row.kind}, ${row.target}, ${label}, ${row.createdAt.getTime()}
      WHERE NOT EXISTS (SELECT 1 FROM alert_channels WHERE user_id = ${userId} AND ${notInArray(alertChannels.id, compared)})`);
    if (inserted.rowsAffected > 0) return summarize(row, label);
  }
}

async function assertUrlFor(kind: 'slack' | 'webhook', raw: string): Promise<URL> {
  const url = await assertPublicHttpsUrl(raw).catch((err: unknown) => {
    throw err instanceof OutboundError ? new ChannelUrlError(err.message) : err;
  });
  if (kind === 'slack' && (url.hostname !== 'hooks.slack.com' || !url.pathname.startsWith('/services/'))) {
    throw new ChannelUrlError('Use a Slack incoming-webhook URL, which starts with https://hooks.slack.com/services/.');
  }
  return url;
}

function summarize(row: AlertChannel, email: string): ChannelSummary {
  const url = channelUrl(row);
  const destination = row.kind === 'email' ? email : url === null ? UNREADABLE : new URL(url).host;
  return { id: row.id, kind: row.kind, label: row.label, destination, createdAt: row.createdAt };
}

export async function listChannels(db: Db, userId: string): Promise<ChannelSummary[]> {
  const rows = await db
    .select({ channel: alertChannels, email: users.email })
    .from(alertChannels)
    .innerJoin(users, eq(users.id, alertChannels.userId))
    .where(eq(alertChannels.userId, userId))
    .orderBy(asc(alertChannels.createdAt));
  return rows.map((r) => summarize(r.channel, r.email));
}

/** The full row, for server-side delivery. */
export async function getChannel(db: Db, userId: string, channelId: string): Promise<AlertChannel> {
  const [row] = await db
    .select()
    .from(alertChannels)
    .where(and(eq(alertChannels.id, channelId), eq(alertChannels.userId, userId)));
  if (!row) throw new UserError('That channel no longer exists.');
  return row;
}

export async function deleteChannel(db: Db, userId: string, channelId: string): Promise<void> {
  const deleted = await db
    .delete(alertChannels)
    .where(and(eq(alertChannels.id, channelId), eq(alertChannels.userId, userId)))
    .returning({ id: alertChannels.id });
  if (deleted.length === 0) throw new UserError('That channel no longer exists.');
}
