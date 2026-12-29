import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createTestDb } from '@/db/testing';
import { alertChannels, alertDeliveries, errorEvents, monitorEvents, monitorRuns, monitors, providerKeys, users } from '@/db/schema';

process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.215.14', family: 4 }] }));

const { deliverAlert, sendToChannel, slackBody, webhookBody } = await import('./deliver');
const { encryptSecret } = await import('@/server/crypto');

const alert = {
  title: 'Quality dropped on Support bot',
  summary: 'Pass rate fell from 92% to 71% <beyond> normal variation & noise.',
  facts: [
    { label: 'Before', value: '92%' },
    { label: 'After', value: '71%' },
  ],
  url: 'https://noisefloor.example/monitors/m1',
};

afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

describe('deliverAlert', async () => {
  const db = await createTestDb();
  const now = new Date();
  await db.insert(users).values({ id: 'u1', email: 'owner@example.com', passwordHash: 'x', emailVerifiedAt: now, createdAt: now });
  await db.insert(providerKeys).values({ id: 'k1', userId: 'u1', provider: 'openai', label: 'k', ciphertext: 'c', last4: '1234', createdAt: now });
  await db.insert(monitors).values({
    id: 'm1', userId: 'u1', name: 'Support bot', provider: 'openai', apiModel: 'gpt', keyId: 'k1',
    maxOutputTokens: 100, samplesPerPrompt: 1, schedule: 'daily', createdAt: now, updatedAt: now,
  });
  await db.insert(monitorRuns).values({ id: 'r1', monitorId: 'm1', trigger: 'schedule', status: 'complete', startedAt: now });
  await db.insert(monitorEvents).values([
    { id: 'e1', monitorId: 'm1', runId: 'r1', kind: 'shift', createdAt: now },
    { id: 'e2', monitorId: 'm1', runId: 'r1', kind: 'anomaly', createdAt: now },
  ]);
  const channels = [
    { id: 'c-webhook', userId: 'u1', kind: 'webhook' as const, target: encryptSecret('https://example.com/hook'), label: 'Hook', createdAt: now },
    { id: 'c-slack', userId: 'u1', kind: 'slack' as const, target: encryptSecret('https://hooks.slack.com/services/T/B/x'), label: 'Slack', createdAt: now },
    { id: 'c-email', userId: 'u1', kind: 'email' as const, target: '', label: 'owner@example.com', createdAt: now },
  ];
  await db.insert(alertChannels).values(channels);
  const [webhook, slack, email] = channels;

  const delivery = async (eventId: string, channelId: string) =>
    (await db.select().from(alertDeliveries).where(eq(alertDeliveries.eventId, eventId))).find((d) => d.channelId === channelId);

  test('sends once per event and channel, even when retried or raced', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok', { status: 200 }));
    const results = await Promise.all([1, 2, 3].map(() => deliverAlert(db, { eventId: 'e1', channel: webhook, alert }, fetchImpl)));
    expect(results.map((r) => r.status).sort()).toEqual(['sent', 'skipped', 'skipped']);
    expect(await deliverAlert(db, { eventId: 'e1', channel: webhook, alert }, fetchImpl)).toEqual({ status: 'skipped' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await delivery('e1', webhook.id)).toMatchObject({ status: 'sent', error: null });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe('https://example.com/hook');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ type: 'alert', eventId: 'e1', title: alert.title, facts: alert.facts, url: alert.url });
    expect(typeof body.sentAt).toBe('string');
  });

  test('a failed send is recorded with its reason and does not throw', async () => {
    const fetchImpl = vi.fn(async () => new Response('channel_not_found <internal detail>', { status: 404 }));
    const result = await deliverAlert(db, { eventId: 'e1', channel: slack, alert }, fetchImpl);
    // The status only: the response body is never echoed.
    expect(result).toEqual({ status: 'failed', error: 'The endpoint returned HTTP 404.' });
    expect(await delivery('e1', slack.id)).toMatchObject({ status: 'failed', error: result.error });
    expect((fetchImpl.mock.calls[0] as unknown as [URL])[0].href).toBe('https://hooks.slack.com/services/T/B/x');

    const throwing = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await deliverAlert(db, { eventId: 'e2', channel: webhook, alert }, throwing)).toEqual({ status: 'failed', error: 'Could not connect to the endpoint.' });
  });

  test('a fault of ours is recorded as such, never by its message', async () => {
    await db.insert(monitorEvents).values({ id: 'e3', monitorId: 'm1', runId: 'r1', kind: 'served_model', createdAt: now });
    const fetchImpl = vi.fn(async () => ({
      status: 200,
      body: {
        cancel: async () => {
          throw new Error('socket for https://example.com/hook?token=secret closed');
        },
      },
    })) as unknown as typeof fetch;
    const logged = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const result = await deliverAlert(db, { eventId: 'e3', channel: webhook, alert }, fetchImpl);
    expect(result).toEqual({ status: 'failed', error: 'Sending stopped because of an internal error on our side.' });
    expect(await delivery('e3', webhook.id)).toMatchObject(result);
    expect(String(logged.mock.calls[0][0])).not.toContain('secret');
  });

  test('email goes to the account address through Resend, and fails cleanly when email is off', async () => {
    expect(await deliverAlert(db, { eventId: 'e1', channel: email, alert }, vi.fn())).toMatchObject({ status: 'failed', error: expect.stringMatching(/not set up/) });

    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'Noisefloor <alerts@example.com>';
    const fetchImpl = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }));
    expect(await deliverAlert(db, { eventId: 'e2', channel: email, alert }, fetchImpl)).toEqual({ status: 'sent' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({ to: ['owner@example.com'], subject: `Noisefloor: ${alert.title}` });
    expect(sent.text).toContain('Before: 92%');
    expect(sent.text).toContain(alert.url);
    expect(sent.html).toContain('&lt;beyond&gt;');
  });

  test('a refused email is recorded for the site’s owner by its status, without the provider’s words', async () => {
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'Noisefloor <alerts@example.com>';
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const refuse = async () => new Response('owner@example.com is suppressed', { status: 403 });
    await expect(sendToChannel(db, email, alert, null, refuse)).rejects.toThrow('The email provider did not accept the message.');
    expect(await db.select().from(errorEvents)).toEqual([
      expect.objectContaining({ kind: 'server', source: 'alert email', summary: 'email not sent: ResendHttp403' }),
    ]);
  });
});

describe('payloads', () => {
  test('slack escapes control characters everywhere they are parsed, so <!channel> cannot ping', () => {
    const body = slackBody({ ...alert, title: 'Monitor <!channel> & co', facts: [{ label: 'Error', value: '<!here> 500' }] });
    expect(body.text).toBe('Monitor &lt;!channel&gt; &amp; co: Pass rate fell from 92% to 71% &lt;beyond&gt; normal variation &amp; noise.');
    // The header is plain_text, which Slack never parses for mentions; every mrkdwn part is escaped.
    expect(JSON.stringify(body.blocks.slice(1))).not.toMatch(/<!(channel|here)>/);
    expect(JSON.stringify(body.blocks)).toContain('&lt;beyond&gt; normal variation &amp; noise');
    expect(JSON.stringify(body.blocks)).toContain(`<${alert.url}|View details on Noisefloor>`);
  });

  test('test webhooks carry a null event id', () => {
    expect(webhookBody(alert, null, new Date(0))).toEqual({ type: 'test', eventId: null, ...alert, sentAt: '1970-01-01T00:00:00.000Z' });
  });
});
