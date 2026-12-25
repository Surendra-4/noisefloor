import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { alertChannels, users } from '@/db/schema';
import { planLimits } from '@/config/monitoring';
import { isEmailConfigured } from '@/server/email';
import { assertPublicHttpsUrl, OutboundError } from '@/server/net';
import { UserError } from './result';

export type ChannelKind = (typeof alertChannels.$inferSelect)['kind'];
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

const userChannels = (db: Db, userId: string) =>
  db.select({ kind: alertChannels.kind, target: alertChannels.target }).from(alertChannels).where(eq(alertChannels.userId, userId));

export async function addChannel(db: Db, userId: string, input: NewChannel): Promise<ChannelSummary> {
  // Checked up front only for a quick, specific answer; the INSERT below is what enforces both rules.
  const existing = await userChannels(db, userId);
  if (existing.length >= planLimits.alertChannels) throw new UserError(AT_LIMIT);

  let target = '';
  let label: string;
  if (input.kind === 'email') {
    // Only the account's own confirmed address, so the product cannot be used to mail strangers.
    if (!isEmailConfigured()) throw new UserError('Email alerts are unavailable because email is not set up on this server.');
    const [user] = await db.select({ email: users.email, verifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
    if (!user.verifiedAt) throw new UserError('Confirm your email address before adding email alerts.');
    label = user.email;
  } else {
    const url = await assertUrlFor(input.kind, input.url);
    target = url.href;
    label = input.label || (input.kind === 'slack' ? 'Slack' : url.hostname);
  }
  if (existing.some((c) => c.kind === input.kind && c.target === target)) throw new UserError(DUPLICATE);

  const row = { id: crypto.randomUUID(), userId, kind: input.kind, target, label, createdAt: new Date() };
  // One statement, so parallel requests cannot exceed the limit or add the same destination twice.
  const inserted = await db.run(sql`
    INSERT INTO alert_channels (id, user_id, kind, target, label, created_at)
    SELECT ${row.id}, ${userId}, ${row.kind}, ${target}, ${label}, ${row.createdAt.getTime()}
    WHERE (SELECT count(*) FROM alert_channels WHERE user_id = ${userId}) < ${planLimits.alertChannels}
      AND NOT EXISTS (SELECT 1 FROM alert_channels WHERE user_id = ${userId} AND kind = ${row.kind} AND target = ${target})`);
  if (inserted.rowsAffected === 0) {
    // A parallel request got there first; say which rule it tripped.
    throw new UserError((await userChannels(db, userId)).length >= planLimits.alertChannels ? AT_LIMIT : DUPLICATE);
  }
  return summarize(row, label);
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
  const destination = row.kind === 'email' ? email : new URL(row.target).host;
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

/** The full row, including the URL, for server-side delivery. */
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
