import 'server-only';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db/client';
import { alertChannels, monitorEvents } from '@/db/schema';
import { site } from '@/config/site';
import { formatDay, formatPercent, formatPlural, formatPoints, shownDifference } from '@/components/format';
import { PROVIDERS } from '@/core/providers/registry';
import { deliverAlert, type Alert } from '@/server/alerts/deliver';

type EventRow = typeof monitorEvents.$inferSelect;

const counts = z.object({ n: z.number(), k: z.number() });

/** `monitor_events.detail` for shift and anomaly events. */
const changeDetail = z.object({
  z: z.number(),
  nBefore: z.number(),
  nAfter: z.number(),
  onsetRunId: z.string(),
  /** Start of the first run in the changed stretch, epoch ms. */
  onsetAt: z.number(),
  /** Runs from the onset to the run that raised the event, inclusive. */
  runsAfter: z.number(),
  /** Prompts with the strongest individual evidence of change, strongest first. */
  movers: z.array(z.object({ promptId: z.string(), name: z.string(), before: counts, after: counts, delta: z.number(), z: z.number() })),
});
export type ChangeDetail = z.infer<typeof changeDetail>;

/** `monitor_events.detail` for served_model events. */
const servedModelDetail = z.object({ before: z.string(), after: z.string() });
export type ServedModelDetail = z.infer<typeof servedModelDetail>;

/** `monitor_events.detail` for run_failed events. */
const runFailedDetail = z.object({
  error: z.string(),
  consecutiveFailures: z.number(),
  /** This failure paused the monitor. */
  paused: z.boolean(),
});
export type RunFailedDetail = z.infer<typeof runFailedDetail>;

/**
 * The fields each event kind needs to be described. An event row that lacks one fails to parse,
 * so a malformed event throws instead of turning into a plausible but wrong alert.
 */
const alertEvent = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['shift', 'anomaly']),
    direction: z.enum(['up', 'down']),
    before: z.number(),
    after: z.number(),
    delta: z.number(),
    ciLow: z.number(),
    ciHigh: z.number(),
    pValue: z.number(),
    detail: changeDetail,
  }),
  z.object({ kind: z.literal('served_model'), detail: servedModelDetail }),
  z.object({ kind: z.literal('run_failed'), detail: runFailedDetail }),
]);

export interface AlertMonitor {
  id: string;
  name: string;
  provider: string;
  apiModel: string;
}

/*
 * One rule for the numbers in the text of every channel: rates as the site shows them, to one decimal,
 * and the change as the difference between the two rates as shown.
 */
const signedPoints = (x: number) => formatPoints(x).replace(' pts', '');
/** The site's one date form, "14 Dec 2026, 09:00 UTC" (format.ts is pure: no UI code reaches the server). */
const utc = (ms: number) => formatDay(ms, { time: true });
const pValue = (p: number) => (p < 0.0001 ? '< 0.0001' : p.toPrecision(2));

/** The prompts that moved in the event's direction, as "name" (k/n → k/n passed). */
function movedPrompts(detail: ChangeDetail, direction: 'up' | 'down'): string {
  const moved = detail.movers.filter((m) => (direction === 'down' ? m.delta < 0 : m.delta > 0)).slice(0, 3);
  if (moved.length === 0) return '';
  const list = moved.map((m) => `"${m.name}" (${m.before.k}/${m.before.n} → ${m.after.k}/${m.after.n} passed)`).join(', ');
  return ` Prompts that moved most: ${list}.`;
}

/** The alert for a monitor event: a plain-words title, what to look at, and the numbers behind it. */
export function alertFor(row: EventRow, monitor: AlertMonitor): Alert {
  const event = alertEvent.parse(row);
  const model = `${PROVIDERS[monitor.provider]?.label ?? monitor.provider} · ${monitor.apiModel}`;
  const url = `${site.url}/monitors/${monitor.id}`;
  const name = `"${monitor.name}"`;

  if (event.kind === 'run_failed') {
    const d = event.detail;
    return {
      title: d.paused ? `${name} was paused after ${d.consecutiveFailures} failed runs in a row` : `A run of ${name} failed`,
      summary: d.paused
        ? `${d.error} Fix the problem, then resume the monitor.`
        : `${d.error} The monitor keeps running on its schedule; if runs keep failing it is paused and you get one more alert.`,
      facts: [
        { label: 'Model', value: model },
        { label: 'Failed runs in a row', value: String(d.consecutiveFailures) },
      ],
      url,
    };
  }

  if (event.kind === 'served_model') {
    const d = event.detail;
    return {
      title: `${name} is now answered by ${d.after} (was ${d.before})`,
      summary: `The provider reports a different model behind "${monitor.apiModel}". Pass rates may move with it; a change bigger than run-to-run noise will be flagged separately.`,
      facts: [
        { label: 'Requested model', value: model },
        { label: 'Served before', value: d.before },
        { label: 'Served now', value: d.after },
      ],
      url,
    };
  }

  const { detail: d, direction, before, after } = event;
  const facts = [
    { label: event.kind === 'shift' ? 'Before' : 'Usual', value: `${formatPercent(before)} (${formatPlural(d.nBefore, 'sample')})` },
    { label: event.kind === 'shift' ? 'After' : 'This run', value: `${formatPercent(after)} (${formatPlural(d.nAfter, 'sample')})` },
    {
      label: 'Change',
      value: `${signedPoints(shownDifference(before, after))} points (95% interval ${signedPoints(event.ciLow)} to ${signedPoints(event.ciHigh)})`,
    },
    { label: 'Runs compared', value: event.kind === 'shift' ? `${d.runsAfter} since ${utc(d.onsetAt)}, against the baseline` : '1, against the baseline' },
    { label: 'Model', value: model },
    { label: 'p-value', value: pValue(event.pValue) },
  ];

  if (event.kind === 'anomaly') {
    return {
      title: `One run of ${name} scored ${formatPercent(after)}, against a usual ${formatPercent(before)}`,
      summary: `A single run was far outside normal run-to-run variation.${movedPrompts(d, direction)} If the next runs are back to normal it was a one-off, such as a provider incident; open the monitor to read that run's replies.`,
      facts,
      url,
    };
  }
  return {
    title: `Pass rate ${direction === 'down' ? 'fell' : 'rose'} from ${formatPercent(before)} to ${formatPercent(after)} on ${name}`,
    summary: `The change started around ${utc(d.onsetAt)} and is bigger than normal run-to-run variation.${movedPrompts(d, direction)} Open the monitor to read the replies${direction === 'down' ? ' that failed' : ''}; if nothing changed on your side, the model's behaviour did.`,
    facts,
    url,
  };
}

/** Sends each new event's alert to every one of the user's channels. Deliveries are idempotent and never throw. */
export async function notify(db: Db, userId: string, monitor: AlertMonitor, events: EventRow[]): Promise<void> {
  if (events.length === 0) return;
  const channels = await db.select().from(alertChannels).where(eq(alertChannels.userId, userId));
  await Promise.all(
    events.flatMap((event) => {
      const alert = alertFor(event, monitor);
      return channels.map((channel) => deliverAlert(db, { eventId: event.id, channel, alert }));
    }),
  );
}
