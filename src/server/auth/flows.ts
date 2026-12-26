import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { users } from '@/db/schema';
import { site } from '@/config/site';
import { isEmailConfigured, sendEmail } from '@/server/email';
import { log } from '@/server/log';
import { emailFailure, reportError } from '@/server/ops/errors';
import { consumeRateLimit, type RateLimit } from '@/server/rate-limit';
import { safeErrorSummary } from '@/server/safe-error';
import { UserError } from '@/server/accounts/result';
import { hashPassword, verifyAgainstDummy, verifyPassword } from './password';
import { createSession, deleteUserSessions, type NewSession, type SessionUser } from './session';
import { consumeEmailToken, createEmailToken, emailTokenUser } from './tokens';

/**
 * Account flows behind the auth server actions. Each takes already-validated input and either
 * returns a result or throws a `UserError` whose message the UI shows as is.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const authLimits = {
  loginIp: { limit: 20, windowMs: 15 * MINUTE },
  // Known and accepted: anyone who knows an address can spend this budget and lock its owner out of
  // logging in for 15 minutes. The alternative, no per-email limit, allows password spraying from many IPs.
  loginEmail: { limit: 10, windowMs: 15 * MINUTE },
  signUpIp: { limit: 5, windowMs: HOUR },
  signUpEmail: { limit: 3, windowMs: HOUR },
  resetIp: { limit: 5, windowMs: HOUR },
  resetEmail: { limit: 3, windowMs: HOUR },
  verifyResend: { limit: 3, windowMs: HOUR },
  // Someone holding a stolen session could otherwise guess the password on the account page, past the
  // login form's limits; each try also costs a hash.
  currentPassword: { limit: 10, windowMs: 15 * MINUTE },
} satisfies Record<string, RateLimit>;

const TOO_MANY = 'Too many attempts. Wait a few minutes and try again.';
const EMAIL_FAILED = 'We could not send the email just now. Try again in a few minutes.';
const EMAIL_UNAVAILABLE = 'Email is not set up on this server, so this is unavailable.';
const BAD_VERIFY_LINK = 'This confirmation link is invalid, expired or already used. Sign in and we will email you a new one.';

async function limit(db: Db, checks: Array<[string, RateLimit]>): Promise<void> {
  // Count every key even after one trips, so a blocked IP still burns its email budget.
  const results = await Promise.all(checks.map(([key, l]) => consumeRateLimit(db, key, l)));
  if (results.includes(false)) throw new UserError(TOO_MANY);
}

async function send(db: Db, to: string, subject: string, text: string): Promise<void> {
  try {
    await sendEmail({ to, subject, text });
  } catch (err) {
    log.error('auth_email_failed', { error: safeErrorSummary(err) });
    await reportError(db, emailFailure('auth email', err));
    throw new UserError(EMAIL_FAILED);
  }
}

const findUser = async (db: Db, email: string) => (await db.select().from(users).where(eq(users.email, email)))[0];

async function sendVerification(db: Db, user: { id: string; email: string }): Promise<void> {
  const token = await createEmailToken(db, user.id, 'verify');
  await send(
    db,
    user.email,
    `Confirm your email for ${site.name}`,
    `Open this link to confirm your email address and sign in to ${site.name}:\n\n${site.url}/verify-email?token=${token}\n\nThe link works once and expires in 24 hours. If you did not sign up, ignore this email.`,
  );
}

export type SignUpOutcome = { kind: 'check-email'; email: string } | { kind: 'signed-in'; session: NewSession };

/**
 * With email configured, sign-up never reveals whether the address is taken: every attempt gets the
 * same "check your inbox" answer (and pays one hash, so timing matches too), and the mailbox owner
 * learns the truth in a private email: a confirmation link for a new or unconfirmed account, a
 * "you already have an account" note otherwise. No session exists until the address is confirmed.
 *
 * Registering someone else's address first gains nothing: an unconfirmed account cannot sign in, and
 * confirming needs the emailed token *and* the password. A repeat sign-up for an unconfirmed account
 * replaces its password, signs out its sessions and revokes earlier links, so whoever registered
 * last must also hold the mailbox to get in. A victim sent a link they did not ask for cannot
 * complete it without the stranger's password and is pointed to password reset, which proves the
 * mailbox, sets their own password and signs everyone else out.
 *
 * Without email there is no private channel, so a taken address is reported directly and new
 * accounts sign in at once; the rate limits are the only brake on enumeration in that mode.
 */
export async function signUp(db: Db, input: { email: string; password: string }, ip: string): Promise<SignUpOutcome> {
  await limit(db, [
    [`signup:ip:${ip}`, authLimits.signUpIp],
    [`signup:email:${input.email}`, authLimits.signUpEmail],
  ]);
  const existing = await findUser(db, input.email);

  if (!isEmailConfigured()) {
    if (existing) throw new UserError('An account with this email already exists. Sign in instead.');
    const user = await insertUser(db, input);
    return { kind: 'signed-in', session: await createSession(db, user.id) };
  }

  if (!existing) {
    await sendVerification(db, await insertUser(db, input));
  } else if (await replaceUnconfirmedPassword(db, existing.id, input.password)) {
    await deleteUserSessions(db, existing.id);
    await sendVerification(db, existing);
  } else {
    await verifyAgainstDummy(input.password); // the other branches each pay one hash
    await send(
      db,
      existing.email,
      `You already have a ${site.name} account`,
      `Someone tried to sign up for ${site.name} with this email address, which already has an account.\n\nSign in: ${site.url}/login\nForgot your password? ${site.url}/forgot-password\n\nIf this was not you, you can ignore this email; nothing has changed.`,
    );
  }
  return { kind: 'check-email', email: input.email };
}

/** Only while the account is unconfirmed: the condition is in the UPDATE, so it cannot race a confirmation. */
async function replaceUnconfirmedPassword(db: Db, userId: string, password: string): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({ passwordHash: await hashPassword(password) })
    .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)))
    .returning({ id: users.id });
  return updated.length > 0;
}

async function insertUser(db: Db, input: { email: string; password: string }) {
  const user = { id: crypto.randomUUID(), email: input.email, passwordHash: await hashPassword(input.password), createdAt: new Date() };
  await db.insert(users).values(user);
  return user;
}

export async function logIn(db: Db, input: { email: string; password: string }, ip: string): Promise<NewSession> {
  await limit(db, [
    [`login:ip:${ip}`, authLimits.loginIp],
    [`login:email:${input.email}`, authLimits.loginEmail],
  ]);
  const user = await findUser(db, input.email);
  const valid = user ? await verifyPassword(input.password, user.passwordHash) : await verifyAgainstDummy(input.password);
  if (!user || !valid) throw new UserError('Email or password is incorrect.');
  // Only after the password check, so this reveals nothing to someone who does not know it.
  if (isEmailConfigured() && !user.emailVerifiedAt) {
    if (await consumeRateLimit(db, `verify:user:${user.id}`, authLimits.verifyResend)) await sendVerification(db, user);
    throw new UserError(`Confirm your email address first: open the link we sent to ${user.email}. Check your inbox and spam folder.`);
  }
  return createSession(db, user.id);
}

/**
 * Answers the same way, in the same time, whether or not the address has an account: the token and
 * email for a real account are handed to `defer` (Next's `after()` in the action) and run once the
 * response has gone.
 */
export async function requestPasswordReset(
  db: Db,
  email: string,
  ip: string,
  defer: (task: () => Promise<void>) => void,
): Promise<void> {
  if (!isEmailConfigured()) throw new UserError(EMAIL_UNAVAILABLE);
  await limit(db, [
    [`reset:ip:${ip}`, authLimits.resetIp],
    [`reset:email:${email}`, authLimits.resetEmail],
  ]);
  const user = await findUser(db, email);
  if (!user) return;
  defer(async () => {
    try {
      const token = await createEmailToken(db, user.id, 'reset');
      await sendEmail({
        to: user.email,
        subject: `Reset your ${site.name} password`,
        text: `Open this link to choose a new password for ${site.name}:\n\n${site.url}/reset-password?token=${token}\n\nThe link works once and expires in 1 hour. Resetting signs you out everywhere else. If you did not ask for this, ignore this email; your password has not changed.`,
      });
    } catch (err) {
      // The response has already gone, and telling the visitor only for real accounts would reveal them.
      log.error('password_reset_email_failed', { error: safeErrorSummary(err) });
      await reportError(db, emailFailure('password reset email', err));
    }
  });
}

/** The address a live reset link is for, masked (`j•••@example.com`), so a visitor can tell a link that is not theirs. */
export async function resetLinkAccount(db: Db, token: string): Promise<string | null> {
  const user = await emailTokenUser(db, token, 'reset');
  if (!user) return null;
  const at = user.email.lastIndexOf('@');
  return `${user.email[0]}•••${user.email.slice(at)}`;
}

/** Sets the new password, confirms the email (the link proves mailbox control), signs out every session and opens a new one. */
export async function resetPassword(db: Db, token: string, password: string): Promise<NewSession> {
  const userId = await consumeEmailToken(db, token, 'reset');
  if (!userId) throw new UserError('This reset link is invalid, expired or already used.');
  const now = new Date();
  const [user] = await db.select({ verifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), emailVerifiedAt: user.verifiedAt ?? now })
    .where(eq(users.id, userId));
  await deleteUserSessions(db, userId);
  return createSession(db, userId);
}

const WRONG_PASSWORD_FOR_LINK =
  'That password does not match the account this link is for. If you did not create this account, or forgot its password, reset the password to take over the address.';

/**
 * Confirms the address, signs out every other session and signs the user in. Needs the account's
 * password as well as the token (see `signUp`), checked before the token is spent.
 */
export async function verifyEmail(db: Db, token: string, password: string): Promise<NewSession> {
  const user = await emailTokenUser(db, token, 'verify');
  if (!user) throw new UserError(BAD_VERIFY_LINK);
  // Password guesses here draw on the same budget as the login form.
  await limit(db, [[`login:email:${user.email}`, authLimits.loginEmail]]);
  if (!(await verifyPassword(password, user.passwordHash))) throw new UserError(WRONG_PASSWORD_FOR_LINK);
  // A re-registration in between revokes the token, and the hash condition rejects a password changed after the check.
  if ((await consumeEmailToken(db, token, 'verify')) !== user.id) throw new UserError(BAD_VERIFY_LINK);
  const confirmed = await db
    .update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(and(eq(users.id, user.id), eq(users.passwordHash, user.passwordHash)))
    .returning({ id: users.id });
  if (confirmed.length === 0) throw new UserError(BAD_VERIFY_LINK);
  await deleteUserSessions(db, user.id);
  return createSession(db, user.id);
}

export async function resendVerification(db: Db, user: SessionUser): Promise<void> {
  if (!isEmailConfigured()) throw new UserError(EMAIL_UNAVAILABLE);
  if (user.emailVerified) throw new UserError('Your email is already confirmed.');
  await limit(db, [[`verify:user:${user.id}`, authLimits.verifyResend]]);
  await sendVerification(db, user);
}

async function checkPassword(db: Db, userId: string, password: string): Promise<void> {
  await limit(db, [[`password:user:${userId}`, authLimits.currentPassword]]);
  const [user] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId));
  if (!user || !(await verifyPassword(password, user.hash))) throw new UserError('That password is incorrect.');
}

/** Signs out every other session too, in case the old password was the reason for the change. */
export async function changePassword(db: Db, userId: string, current: string, next: string): Promise<NewSession> {
  await checkPassword(db, userId, current);
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
  await deleteUserSessions(db, userId);
  return createSession(db, userId);
}

/** Deletes the user; foreign keys cascade to sessions, keys, channels, monitors and their history. */
export async function deleteAccount(db: Db, userId: string, password: string): Promise<void> {
  await checkPassword(db, userId, password);
  await db.delete(users).where(eq(users.id, userId));
}
