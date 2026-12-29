import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { EventHistory } from '@/app/monitors/[id]/EventHistory';
import { ChannelItem } from '@/app/account/rows';
import { alertDeliveries, monitorEvents } from '@/db/schema';
import { getMonitor } from '@/server/monitors/queries';
import { createMonitor } from '@/server/monitors/service';
import { runMonitor } from '@/server/monitors/run';
import { addWebhooks, fakeComplete, monitorInput, setupDb, T0, WEBHOOK } from '@/server/monitors/testing';
import { INTERRUPTED } from './deliver';
import { failedDeliveries, lastDeliveryFailures } from './failures';

/** The first webhook takes every alert; the second answers HTTP 500. */
vi.stubGlobal('fetch', async (url: URL) => new Response('private words of the endpoint', { status: String(url).endsWith('/1') ? 500 : 200 }));

describe('alerts that did not arrive', async () => {
  const { db, key1 } = await setupDb();
  await addWebhooks(db, 'u1', 2);
  const { id } = await createMonitor(db, 'u1', monitorInput(key1), new Date(T0));
  // A new served model is an event, and so an alert to both channels.
  for (const [hour, model] of [[1, 'gpt-a'], [2, 'gpt-b']] as const) {
    await runMonitor(db, id, { trigger: 'manual', complete: fakeComplete(() => 1, 1, model), now: () => new Date(T0 + hour * 3_600_000) });
  }
  const [event] = await db.select().from(monitorEvents);
  const reason = 'The endpoint returned HTTP 500.';

  test('the monitor read names the channel and the recorded reason, never the address', async () => {
    const [read] = (await getMonitor(db, 'u1', id))!.events;
    expect(read.failedDeliveries).toEqual([{ channelId: 'u1-ch1', channelKind: 'webhook', channelLabel: 'hook 1', at: expect.any(Number), reason }]);

    const html = renderToStaticMarkup(createElement(EventHistory, { events: [read] }));
    expect(html).toContain('Alert not delivered to “hook 1” on ');
    expect(html).toContain(`UTC. ${reason}`);
    expect(html).not.toContain(WEBHOOK);
    expect(html).not.toContain('93.184.215.14');
    expect(html).not.toContain('private words');
  });

  test('a channel reports its newest alert only, and only to its owner', async () => {
    const failures = await lastDeliveryFailures(db, 'u1');
    expect([...failures]).toEqual([['u1-ch1', { at: expect.any(Number), reason }]]);
    expect(await lastDeliveryFailures(db, 'u2')).toEqual(new Map());

    const row = renderToStaticMarkup(
      createElement(ChannelItem, { id: 'u1-ch1', kind: 'webhook', label: 'hook 1', destination: 'example.com', lastFailure: failures.get('u1-ch1') }),
    );
    expect(row).toContain('Delivery failed');
    expect(row).toContain('The last alert from a monitor did not arrive here (');
    expect(row).toContain('a test alert does not clear it.');
    expect(row).toContain(reason);
    const fine = renderToStaticMarkup(createElement(ChannelItem, { id: 'u1-ch0', kind: 'webhook', label: 'hook 0', destination: 'example.com' }));
    expect(fine).not.toContain('failed');

    // A later alert that arrived clears it.
    const later = new Date(Date.now() + 1000);
    await db.insert(monitorEvents).values({ id: 'later', monitorId: id, runId: event.runId, kind: 'anomaly', createdAt: later });
    await db.insert(alertDeliveries).values({ id: 'd-later', eventId: 'later', channelId: 'u1-ch1', status: 'sent', createdAt: later });
    expect(await lastDeliveryFailures(db, 'u1')).toEqual(new Map());
  });

  test('a delivery still on its way is not called failed; one that never finished is', async () => {
    const sentAt = new Date(Date.now() + 10_000);
    await db.insert(monitorEvents).values({ id: 'sending', monitorId: id, runId: event.runId, kind: 'shift', createdAt: sentAt });
    await db.insert(alertDeliveries).values({ id: 'd-sending', eventId: 'sending', channelId: 'u1-ch0', status: 'failed', error: INTERRUPTED, createdAt: sentAt });
    expect(await failedDeliveries(db, ['sending'], new Date(sentAt.getTime() + 5_000))).toEqual(new Map());
    expect((await lastDeliveryFailures(db, 'u1', new Date(sentAt.getTime() + 5_000))).has('u1-ch0')).toBe(false);

    const afterwards = new Date(sentAt.getTime() + 3_600_000);
    expect((await failedDeliveries(db, ['sending'], afterwards)).get('sending')?.[0].reason).toBe(INTERRUPTED);
    expect((await lastDeliveryFailures(db, 'u1', afterwards)).get('u1-ch0')?.reason).toBe(INTERRUPTED);
  });

  test('a reason that names the address’s host is reworded', async () => {
    await db.insert(monitorEvents).values({ id: 'unresolved', monitorId: id, runId: event.runId, kind: 'run_failed', createdAt: new Date(T0) });
    await db.insert(alertDeliveries).values({ id: 'd-unresolved', eventId: 'unresolved', channelId: 'u1-ch0', status: 'failed', error: 'Could not resolve hooks.private-host.example.', createdAt: new Date(T0) });
    const [failure] = (await failedDeliveries(db, ['unresolved'])).get('unresolved')!;
    expect(failure.reason).toBe('The host name of the address could not be found.');
  });
});
