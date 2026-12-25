import { afterEach, describe, expect, test, vi } from 'vitest';
import { createTestDb } from '@/db/testing';
import { users } from '@/db/schema';

vi.mock('node:dns/promises', () => ({
  lookup: async (host: string) => [{ address: host === 'intranet.example.com' ? '10.0.0.8' : '93.184.215.14', family: 4 }],
}));

const { addChannel, ChannelUrlError, deleteChannel, getChannel, listChannels } = await import('./channels');

/** A URL problem: reported on the form's url field, with its message kept. */
const urlError = (message: RegExp) => expect.objectContaining({ name: 'UserError', field: 'url', message: expect.stringMatching(message) });

afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

describe('alert channels', async () => {
  const db = await createTestDb();
  const now = new Date();
  await db.insert(users).values([
    { id: 'u1', email: 'owner@example.com', passwordHash: 'x', emailVerifiedAt: now, createdAt: now },
    { id: 'u2', email: 'unverified@example.com', passwordHash: 'x', createdAt: now },
  ]);
  const SLACK = 'https://hooks.slack.com/services/T000/B000/secretsecret';

  test('email channels: only the confirmed account address, only when email is configured', async () => {
    await expect(addChannel(db, 'u1', { kind: 'email' })).rejects.toThrow(/not set up/);
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'a@example.com';
    await expect(addChannel(db, 'u2', { kind: 'email' })).rejects.toThrow(/Confirm your email/);
    const email = await addChannel(db, 'u1', { kind: 'email' });
    expect(email).toMatchObject({ kind: 'email', destination: 'owner@example.com' });
    await expect(addChannel(db, 'u1', { kind: 'email' })).rejects.toThrow(/already have/);
  });

  test('slack channels must be incoming-webhook URLs; the URL is never listed back', async () => {
    await expect(addChannel(db, 'u1', { kind: 'slack', url: 'https://example.com/services/x', label: '' })).rejects.toEqual(urlError(/hooks.slack.com/));
    await expect(addChannel(db, 'u1', { kind: 'slack', url: 'https://hooks.slack.com/api/x', label: '' })).rejects.toEqual(urlError(/hooks.slack.com/));
    const slack = await addChannel(db, 'u1', { kind: 'slack', url: SLACK, label: '' });
    expect(slack).toMatchObject({ kind: 'slack', label: 'Slack', destination: 'hooks.slack.com' });
    expect(JSON.stringify(await listChannels(db, 'u1'))).not.toContain('secretsecret');
    expect((await getChannel(db, 'u1', slack.id)).target).toBe(SLACK);
  });

  test('webhook channels must be public https URLs', async () => {
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'http://example.com/hook', label: '' })).rejects.toEqual(urlError(/https/));
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'https://intranet.example.com/hook', label: '' })).rejects.toEqual(urlError(/public/));
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'https://169.254.169.254/', label: '' })).rejects.toEqual(urlError(/public/));
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'not a url', label: '' })).rejects.toBeInstanceOf(ChannelUrlError);
    const hook = await addChannel(db, 'u2', { kind: 'webhook', url: 'https://example.com/hook?token=abc', label: 'Pager' });
    expect(hook).toMatchObject({ kind: 'webhook', label: 'Pager', destination: 'example.com' });
  });

  test('enforces the plan limit and ownership on delete', async () => {
    for (let i = 0; i < 4; i++) await addChannel(db, 'u2', { kind: 'webhook', url: `https://example.com/h${i}`, label: '' });
    // The plan limit is about the account, not the URL: it stays a form-level message.
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'https://example.com/h9', label: '' })).rejects.toThrow(/up to 5/);
    await expect(addChannel(db, 'u2', { kind: 'webhook', url: 'https://example.com/h9', label: '' })).rejects.not.toBeInstanceOf(ChannelUrlError);
    const [first] = await listChannels(db, 'u2');
    await expect(deleteChannel(db, 'u1', first.id)).rejects.toThrow(/no longer exists/);
    await expect(getChannel(db, 'u1', first.id)).rejects.toThrow(/no longer exists/);
    await deleteChannel(db, 'u2', first.id);
    expect(await listChannels(db, 'u2')).toHaveLength(4);
  });

  test('parallel adds cannot exceed the plan limit or duplicate a destination', async () => {
    await db.insert(users).values({ id: 'u3', email: 'c@example.com', passwordHash: 'x', createdAt: now });
    const many = await Promise.allSettled(
      Array.from({ length: 9 }, (_, i) => addChannel(db, 'u3', { kind: 'webhook', url: `https://example.com/p${i}`, label: '' })),
    );
    expect(many.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(await listChannels(db, 'u3')).toHaveLength(5);

    await db.insert(users).values({ id: 'u4', email: 'd@example.com', passwordHash: 'x', createdAt: now });
    const same = await Promise.allSettled(
      Array.from({ length: 4 }, () => addChannel(db, 'u4', { kind: 'webhook', url: 'https://example.com/same', label: '' })),
    );
    expect(same.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await listChannels(db, 'u4')).toHaveLength(1);
  });

  test('only port 443 is accepted', async () => {
    await db.insert(users).values({ id: 'u5', email: 'e@example.com', passwordHash: 'x', createdAt: now });
    await expect(addChannel(db, 'u5', { kind: 'webhook', url: 'https://example.com:8443/hook', label: '' })).rejects.toEqual(urlError(/port \(443\)/));
  });
});
