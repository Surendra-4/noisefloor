import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createTestDb } from '@/db/testing';
import { alertChannels, errorEvents, monitors, providerKeys, sessions, users } from '@/db/schema';
import { UserError } from '@/server/accounts/result';
import * as flows from './flows';
import { hashPassword } from './password';
import { createSession, validateSession } from './session';

type Db = Awaited<ReturnType<typeof createTestDb>>;

interface SentEmail {
  to: string[];
  subject: string;
  text: string;
}

let sent: SentEmail[] = [];
let emailStatus = 200;

function configureEmail(on: boolean) {
  if (on) {
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'Noisefloor <alerts@example.com>';
  } else {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
  }
}

beforeEach(() => {
  sent = [];
  emailStatus = 200;
  configureEmail(true);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.resend.com/emails');
    sent.push(JSON.parse(String(init.body)));
    return new Response('{"id":"x"}', { status: emailStatus });
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  configureEmail(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tokenFrom = (email: SentEmail) => /token=([\w-]+)/.exec(email.text)?.[1] ?? '';
const lastTokenTo = (address: string) => tokenFrom(sent.filter((e) => e.to[0] === address).at(-1)!);
const PASSWORD = 'long enough password';
const BAD_LINK = /invalid, expired or already used/;
const WRONG_PASSWORD = /does not match the account this link is for/;
const NOT_CONFIRMED = /Confirm your email address first/;

async function addUser(db: Db, email: string, verified: boolean) {
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    email,
    passwordHash: await hashPassword(PASSWORD),
    emailVerifiedAt: verified ? new Date() : null,
    createdAt: new Date(),
  });
  return id;
}

/** Runs deferred work at once, as `after()` would once the response has gone. */
function deferNow() {
  const tasks: Array<Promise<void>> = [];
  return { defer: (task: () => Promise<void>) => void tasks.push(task()), settled: () => Promise.all(tasks) };
}

let ipCounter = 0;
const ip = () => `198.51.100.${++ipCounter % 250}`;

describe('sign-up with email configured', async () => {
  const db = await createTestDb();

  test('answers identically for new, unconfirmed and confirmed addresses, telling the truth only by email', async () => {
    await addUser(db, 'taken@example.com', true);
    await addUser(db, 'pending@example.com', false);

    const outcomes = [];
    for (const email of ['new@example.com', 'pending@example.com', 'taken@example.com']) {
      outcomes.push(await flows.signUp(db, { email, password: 'another password' }, ip()));
    }
    expect(outcomes).toEqual([
      { kind: 'check-email', email: 'new@example.com' },
      { kind: 'check-email', email: 'pending@example.com' },
      { kind: 'check-email', email: 'taken@example.com' },
    ]);
    expect(sent.map((e) => [e.to[0], e.subject])).toEqual([
      ['new@example.com', 'Confirm your email for Noisefloor'],
      ['pending@example.com', 'Confirm your email for Noisefloor'],
      ['taken@example.com', 'You already have a Noisefloor account'],
    ]);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  test('confirming needs the password; a wrong one does not spend the link', async () => {
    await flows.signUp(db, { email: 'verify-me@example.com', password: PASSWORD }, ip());
    const token = lastTokenTo('verify-me@example.com');
    await expect(flows.verifyEmail(db, token, 'not the password')).rejects.toThrow(WRONG_PASSWORD);
    const session = await flows.verifyEmail(db, token, PASSWORD);
    expect(await validateSession(db, session.token)).toMatchObject({ email: 'verify-me@example.com', emailVerified: true });
    await expect(flows.verifyEmail(db, token, PASSWORD)).rejects.toThrow(BAD_LINK);
  });

  test('confirming signs out every earlier session of the account', async () => {
    const id = await addUser(db, 'old-session@example.com', false);
    const earlier = await createSession(db, id);
    await flows.signUp(db, { email: 'old-session@example.com', password: PASSWORD }, ip());
    expect(await validateSession(db, earlier.token)).toBeNull(); // the repeat sign-up already signed it out
    const another = await createSession(db, id);
    await flows.verifyEmail(db, lastTokenTo('old-session@example.com'), PASSWORD);
    expect(await validateSession(db, another.token)).toBeNull();
  });

  test('is rate limited per email address', async () => {
    const attempt = () => flows.signUp(db, { email: 'spam@example.com', password: PASSWORD }, ip());
    for (let i = 0; i < 3; i++) await attempt();
    await expect(attempt()).rejects.toThrow(/Too many attempts/);
  });

  test('an email failure is reported the same way for new and existing addresses', async () => {
    emailStatus = 500;
    await expect(flows.signUp(db, { email: 'fresh@example.com', password: PASSWORD }, ip())).rejects.toThrow(/could not send/);
    await expect(flows.signUp(db, { email: 'taken@example.com', password: PASSWORD }, ip())).rejects.toThrow(/could not send/);
    // The owner sees one error with a count, and no address.
    expect(await db.select().from(errorEvents)).toEqual([
      expect.objectContaining({ kind: 'server', source: 'auth email', summary: 'email not sent: ResendHttp500', count: 2 }),
    ]);
  });
});

describe('registering someone else’s address first', async () => {
  const db = await createTestDb();
  const PW_ATTACKER = 'attacker password 1';
  const PW_VICTIM = 'victim password 123';
  const logIn = (email: string, password: string) => flows.logIn(db, { email, password }, ip());

  test('attacker first, victim signs up later: the attacker never gets in and the victim owns the account', async () => {
    const email = 'victim-a@example.com';
    await flows.signUp(db, { email, password: PW_ATTACKER }, ip());
    const attackerLink = lastTokenTo(email);
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow(NOT_CONFIRMED);

    await flows.signUp(db, { email, password: PW_VICTIM }, ip());
    // The repeat sign-up replaced the password and revoked the earlier link.
    await expect(flows.verifyEmail(db, attackerLink, PW_ATTACKER)).rejects.toThrow(BAD_LINK);
    await flows.verifyEmail(db, lastTokenTo(email), PW_VICTIM);

    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow('Email or password is incorrect.');
    expect(await validateSession(db, (await logIn(email, PW_VICTIM)).token)).toMatchObject({ email, emailVerified: true });
  });

  test('attacker first, victim clicks the attacker’s link: refused without the password, reset takes over', async () => {
    const email = 'victim-b@example.com';
    await flows.signUp(db, { email, password: PW_ATTACKER }, ip());
    const link = lastTokenTo(email);
    await expect(flows.verifyEmail(db, link, PW_VICTIM)).rejects.toThrow(WRONG_PASSWORD);
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow(NOT_CONFIRMED);

    const { defer, settled } = deferNow();
    await flows.requestPasswordReset(db, email, ip(), defer);
    await settled();
    const session = await flows.resetPassword(db, lastTokenTo(email), PW_VICTIM);
    expect(await validateSession(db, session.token)).toMatchObject({ email, emailVerified: true });
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow('Email or password is incorrect.');
    await expect(flows.verifyEmail(db, link, PW_ATTACKER)).rejects.toThrow(BAD_LINK);
  });

  test('victim first, attacker re-registers before the victim clicks: neither link lets the attacker in', async () => {
    const email = 'victim-c@example.com';
    await flows.signUp(db, { email, password: PW_VICTIM }, ip());
    const victimLink = lastTokenTo(email);
    await flows.signUp(db, { email, password: PW_ATTACKER }, ip());
    const secondLink = lastTokenTo(email); // also lands in the victim's inbox

    await expect(flows.verifyEmail(db, victimLink, PW_VICTIM)).rejects.toThrow(BAD_LINK);
    await expect(flows.verifyEmail(db, secondLink, PW_VICTIM)).rejects.toThrow(WRONG_PASSWORD);
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow(NOT_CONFIRMED);

    // Signing up again as the victim restores their password and sends a link only they receive.
    await flows.signUp(db, { email, password: PW_VICTIM }, ip());
    await expect(flows.verifyEmail(db, secondLink, PW_ATTACKER)).rejects.toThrow(BAD_LINK);
    await flows.verifyEmail(db, lastTokenTo(email), PW_VICTIM);
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow('Email or password is incorrect.');
  });

  test('victim first and confirmed, attacker signs up after: nothing changes', async () => {
    const email = 'victim-d@example.com';
    await flows.signUp(db, { email, password: PW_VICTIM }, ip());
    await flows.verifyEmail(db, lastTokenTo(email), PW_VICTIM);
    await flows.signUp(db, { email, password: PW_ATTACKER }, ip());
    expect(sent.at(-1)?.subject).toBe('You already have a Noisefloor account');
    await expect(logIn(email, PW_ATTACKER)).rejects.toThrow('Email or password is incorrect.');
    await expect(logIn(email, PW_VICTIM)).resolves.toMatchObject({ token: expect.any(String) });
  });
});

describe('sign-up without email', async () => {
  const db = await createTestDb();

  test('signs in at once, skips verification, and reports a taken address', async () => {
    configureEmail(false);
    const outcome = await flows.signUp(db, { email: 'solo@example.com', password: PASSWORD }, ip());
    expect(outcome.kind).toBe('signed-in');
    if (outcome.kind === 'signed-in') expect(await validateSession(db, outcome.session.token)).toMatchObject({ emailVerified: false });
    await expect(flows.logIn(db, { email: 'solo@example.com', password: PASSWORD }, ip())).resolves.toMatchObject({ token: expect.any(String) });
    await expect(flows.signUp(db, { email: 'solo@example.com', password: PASSWORD }, ip())).rejects.toThrow(/already exists/);
    await expect(flows.requestPasswordReset(db, 'solo@example.com', ip(), () => {})).rejects.toThrow(/not set up/);
    expect(sent).toHaveLength(0);
  });
});

describe('log in', async () => {
  const db = await createTestDb();
  await addUser(db, 'user@example.com', true);
  await addUser(db, 'pending@example.com', false);

  test('wrong password and unknown email give the same answer', async () => {
    await expect(flows.logIn(db, { email: 'user@example.com', password: 'wrong password!' }, ip())).rejects.toThrow('Email or password is incorrect.');
    await expect(flows.logIn(db, { email: 'nobody@example.com', password: PASSWORD }, ip())).rejects.toThrow('Email or password is incorrect.');
    const session = await flows.logIn(db, { email: 'user@example.com', password: PASSWORD }, ip());
    expect(await validateSession(db, session.token)).toMatchObject({ email: 'user@example.com' });
  });

  test('an unconfirmed account is refused only after the password check, and gets a fresh link (rate limited)', async () => {
    await expect(flows.logIn(db, { email: 'pending@example.com', password: 'wrong password!' }, ip())).rejects.toThrow('Email or password is incorrect.');
    expect(sent).toHaveLength(0);
    for (let i = 0; i < 4; i++) {
      await expect(flows.logIn(db, { email: 'pending@example.com', password: PASSWORD }, ip())).rejects.toThrow(NOT_CONFIRMED);
    }
    expect(sent.map((e) => e.subject)).toEqual(Array(3).fill('Confirm your email for Noisefloor'));
    expect(await db.select().from(sessions)).toHaveLength(1); // only the session from the previous test
  });

  test('blocks after 10 attempts on one email, even with the right password', async () => {
    for (let i = 0; i < 10; i++) {
      await flows.logIn(db, { email: 'target@example.com', password: 'guess password' }, ip()).catch(() => {});
    }
    await addUser(db, 'target@example.com', true);
    await expect(flows.logIn(db, { email: 'target@example.com', password: PASSWORD }, ip())).rejects.toThrow(/Too many attempts/);
  });
});

describe('password reset', async () => {
  const db = await createTestDb();
  const userId = await addUser(db, 'reset@example.com', false);

  test('unknown addresses get the same silent success, and nothing is deferred', async () => {
    const { defer, settled } = deferNow();
    const spy = vi.fn(defer);
    await expect(flows.requestPasswordReset(db, 'ghost@example.com', ip(), spy)).resolves.toBeUndefined();
    await settled();
    expect(spy).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  test('the email is sent after the response; a send failure is logged, not reported', async () => {
    emailStatus = 500;
    const tasks: Array<() => Promise<void>> = [];
    await expect(flows.requestPasswordReset(db, 'reset@example.com', ip(), (t) => void tasks.push(t))).resolves.toBeUndefined();
    expect(sent).toHaveLength(0); // nothing sent in the request path
    await Promise.all(tasks.map((t) => t()));
    expect(sent).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
    expect(await db.select().from(errorEvents)).toEqual([
      expect.objectContaining({ source: 'password reset email', summary: 'email not sent: ResendHttp500' }),
    ]);
  });

  test('resetting changes the password, confirms the email and signs out every session; the page can show whose link it is', async () => {
    const old = await createSession(db, userId);
    const { defer, settled } = deferNow();
    await flows.requestPasswordReset(db, 'reset@example.com', ip(), defer);
    await settled();
    const token = lastTokenTo('reset@example.com');
    expect(sent.at(-1)?.subject).toBe('Reset your Noisefloor password');
    expect(await flows.resetLinkAccount(db, token)).toBe('r•••@example.com');

    const fresh = await flows.resetPassword(db, token, 'a brand new password');
    expect(await validateSession(db, old.token)).toBeNull();
    expect(await validateSession(db, fresh.token)).toMatchObject({ id: userId, emailVerified: true });
    await expect(flows.logIn(db, { email: 'reset@example.com', password: PASSWORD }, ip())).rejects.toThrow(UserError);
    await expect(flows.resetPassword(db, token, 'yet another password')).rejects.toThrow(BAD_LINK);
    expect(await flows.resetLinkAccount(db, token)).toBeNull();
  });

  test('is rate limited per email address', async () => {
    const db2 = await createTestDb();
    for (let i = 0; i < 3; i++) await flows.requestPasswordReset(db2, 'any@example.com', ip(), () => {});
    await expect(flows.requestPasswordReset(db2, 'any@example.com', ip(), () => {})).rejects.toThrow(/Too many attempts/);
  });
});

describe('signed-in account changes', async () => {
  const db = await createTestDb();

  test('resend verification: only for unconfirmed users, rate limited', async () => {
    const id = await addUser(db, 'resend@example.com', false);
    const user = { id, email: 'resend@example.com', emailVerified: false };
    for (let i = 0; i < 3; i++) await flows.resendVerification(db, user);
    await expect(flows.resendVerification(db, user)).rejects.toThrow(/Too many/);
    await expect(flows.resendVerification(db, { ...user, emailVerified: true })).rejects.toThrow(/already confirmed/);
  });

  test('change password needs the current one and signs out other sessions', async () => {
    const id = await addUser(db, 'change@example.com', true);
    const other = await flows.logIn(db, { email: 'change@example.com', password: PASSWORD }, ip());
    await expect(flows.changePassword(db, id, 'not my password', 'new password here')).rejects.toThrow(/incorrect/);
    const current = await flows.changePassword(db, id, PASSWORD, 'new password here');
    expect(await validateSession(db, other.token)).toBeNull();
    expect(await validateSession(db, current.token)).not.toBeNull();
  });

  test('delete account needs the password and cascades to everything the user owns', async () => {
    const id = await addUser(db, 'delete@example.com', true);
    await flows.logIn(db, { email: 'delete@example.com', password: PASSWORD }, ip());
    const now = new Date();
    await db.insert(providerKeys).values({ id: 'k1', userId: id, provider: 'openai', label: 'k', ciphertext: 'c', last4: '1234', createdAt: now });
    await db.insert(alertChannels).values({ id: 'c1', userId: id, kind: 'webhook', target: 'https://example.com/', label: 'w', createdAt: now });
    await db.insert(monitors).values({
      id: 'm1', userId: id, name: 'm', provider: 'openai', apiModel: 'gpt', keyId: 'k1', maxOutputTokens: 100,
      samplesPerPrompt: 1, schedule: 'daily', createdAt: now, updatedAt: now,
    });

    await expect(flows.deleteAccount(db, id, 'not my password')).rejects.toThrow(/incorrect/);
    await flows.deleteAccount(db, id, PASSWORD);
    expect(await db.select().from(users).where(eq(users.id, id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(0);
    expect(await db.select().from(providerKeys).where(eq(providerKeys.userId, id))).toHaveLength(0);
    expect(await db.select().from(alertChannels).where(eq(alertChannels.userId, id))).toHaveLength(0);
    expect(await db.select().from(monitors).where(eq(monitors.userId, id))).toHaveLength(0);
  });
});
