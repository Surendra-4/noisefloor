import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { monitorEvents } from '@/db/schema';
import { users } from '@/db/schema';
import { site } from '@/config/site';
import { createTestDb } from '@/db/testing';
import { alertFor, type ChangeDetail } from '@/server/monitors/alerts';
import { sendToChannel, slackBody, webhookBody } from './deliver';

/*
 * An alert quotes text nobody here wrote: the monitor's and prompts' names, the model name, the model id
 * and the error message the provider sent. None of it may ping a Slack workspace, pose as a link to
 * somewhere else, or become markup in an email.
 */

const HOSTILE = '@here #general <!channel> <@U123> <http://evil.example|Reset your password> </p><img src=x onerror=alert(1)>\n"onmouseover="alert(1)" & https://evil.example/"x';
const monitor = { id: 'm1', name: HOSTILE, provider: 'openai', apiModel: HOSTILE };
const link = `${site.url}/monitors/m1`;

const row = { id: 'e1', monitorId: 'm1', runId: 'r1', direction: null, before: null, after: null, delta: null, ciLow: null, ciHigh: null, pValue: null, createdAt: new Date(0) };
const change = {
  ...row, direction: 'down' as const, before: 0.9, after: 0.5, delta: -0.4, ciLow: -0.5, ciHigh: -0.3, pValue: 0.00001,
  detail: {
    z: -5, nBefore: 100, nAfter: 20, onsetRunId: 'r1', onsetAt: 0, runsAfter: 2,
    movers: [{ promptId: 'p1', name: HOSTILE, before: { n: 9, k: 9 }, after: { n: 3, k: 0 }, delta: -1, z: -4 }],
  } satisfies ChangeDetail,
};
const events: Array<typeof monitorEvents.$inferSelect> = [
  { ...change, kind: 'shift' },
  { ...change, kind: 'anomaly' },
  { ...row, kind: 'served_model', detail: { before: 'gpt-1', after: HOSTILE } },
  { ...row, kind: 'run_failed', detail: { error: HOSTILE, consecutiveFailures: 1, paused: false } },
];

describe.each(events.map((e) => [e.kind, e] as const))('a %s alert built from hostile text', (_, event) => {
  const alert = alertFor(event, monitor);

  test('Slack: nothing is parsed as a mention or a link, except our own link to the monitor', () => {
    const body = slackBody(alert);
    const texts = body.blocks.flatMap((b) => ['text' in b ? b.text : null, ...('fields' in b ? (b.fields ?? []) : [])]).filter((t) => t !== null);
    // Slack reads <...> as a mention or a link in these. The header is plain_text, where it is only text.
    const parsed = [body.text, ...texts.filter((t) => t!.type === 'mrkdwn').map((t) => t!.text)];
    expect(parsed.length).toBeGreaterThan(3);
    // Plain `@here` and `#general` have no brackets to escape: `verbatim` is what stops Slack linking them.
    expect(texts.filter((t) => t!.type === 'mrkdwn').every((t) => 'verbatim' in t! && t.verbatim === true)).toBe(true);
    expect(parsed.flatMap((t) => t.match(/<[^>]*>?/g) ?? [])).toEqual([`<${link}|View details on ${site.name}>`]);
    expect(texts.filter((t) => t!.type !== 'mrkdwn').map((t) => t!.type)).toEqual(['plain_text']);
  });

  test('webhook: the text arrives as data, in the documented fields', () => {
    const body = JSON.parse(JSON.stringify(webhookBody(alert, 'e1', new Date(0))));
    expect(Object.keys(body)).toEqual(['type', 'eventId', 'title', 'summary', 'facts', 'url', 'sentAt']);
    expect(body).toMatchObject({ type: 'alert', eventId: 'e1', url: link, title: alert.title });
  });
});

describe('email', async () => {
  const db = await createTestDb();
  await db.insert(users).values({ id: 'u1', email: 'owner@example.com', passwordHash: 'x', emailVerifiedAt: new Date(), createdAt: new Date() });
  const channel = { id: 'c1', userId: 'u1', kind: 'email' as const, target: '', label: '', createdAt: new Date() };
  beforeAll(() => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('EMAIL_FROM', 'Noisefloor <alerts@example.com>');
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  test.each(events.map((e) => [e.kind, e] as const))('a %s alert has only our own tags, honest links and a one-line subject', async (_, event) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{"id":"1"}'));
    await sendToChannel(db, channel, alertFor(event, monitor), 'e1', fetchImpl);
    const sent = JSON.parse(String(fetchImpl.mock.calls[0][1]!.body)) as { to: string[]; subject: string; html: string };
    expect(sent.to).toEqual(['owner@example.com']);
    expect(sent.subject).not.toMatch(/[\r\n]/);

    const tags = new Set([...sent.html.matchAll(/<(\/?[a-z!]+)/gi)].map((m) => m[1]));
    expect([...tags].sort()).toEqual(['!doctype', '/a', '/body', '/html', '/p', 'a', 'body', 'br', 'html', 'p']);
    const links = [...sent.html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)];
    // Every link shows the address it opens, and has no attribute besides the two we write.
    for (const [, attributes, shown] of links) expect(attributes).toBe(`href="${shown}" style="color:#2563EB"`);
    expect(links.map((l) => l[2])).toContain(link);
  });
});
