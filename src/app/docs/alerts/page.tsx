import type { Metadata } from 'next';
import Link from 'next/link';
import { monitorDetectConfig, monitorRunConfig, monitorSensitivity } from '@/config/monitoring';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { PAGE_DATES } from '@/content/dates';
import { fmt } from '@/content/numbers';
import { slackBody, webhookBody } from '@/server/alerts/deliver';
import { alertFor, type ChangeDetail } from '@/server/monitors/alerts';
import { pageMetadata } from '../../_lib/seo';
import { DocsPager, DocsRail, docsSubCrumbs } from '../_nav';

const DESCRIPTION = `When a ${site.name} monitor sends an alert, what the alert contains, and the exact JSON a webhook receives, plus Slack and email delivery.`;

export const metadata: Metadata = pageMetadata({
  title: 'Alerts and webhook payload for private monitors',
  description: DESCRIPTION,
  path: '/docs/alerts',
  image: '/docs/opengraph-image',
});

const TOC: TocEntry[] = [
  { id: 'when-alerts-are-sent', label: 'When alerts are sent' },
  { id: 'what-an-alert-contains', label: 'What an alert contains' },
  { id: 'webhook', label: 'Webhook payload' },
  { id: 'slack', label: 'Slack' },
  { id: 'email', label: 'Email' },
];

/**
 * An example alert, produced by the same function that writes real ones. Every value here is
 * invented for the page and labelled as such where it is shown.
 */
function exampleAlert() {
  const onsetAt = Date.UTC(2026, 11, 14, 9, 0);
  const detail: ChangeDetail = {
    z: -4.1,
    nBefore: 1800,
    nAfter: 240,
    onsetRunId: 'example-run',
    onsetAt,
    runsAfter: 8,
    movers: [
      { promptId: 'p1', name: 'Refund policy reply', before: { n: 180, k: 171 }, after: { n: 24, k: 14 }, delta: 14 / 24 - 171 / 180, z: -4.6 },
      { promptId: 'p2', name: 'Order JSON', before: { n: 180, k: 176 }, after: { n: 24, k: 19 }, delta: 19 / 24 - 176 / 180, z: -3.2 },
    ],
  };
  const event = {
    id: 'evt_example',
    monitorId: 'mon_example',
    runId: 'run_example',
    kind: 'shift' as const,
    direction: 'down' as const,
    before: 0.93,
    after: 0.81,
    delta: -0.12,
    ciLow: -0.18,
    ciHigh: -0.06,
    pValue: 0.00004,
    detail: detail as unknown as Record<string, unknown>,
    createdAt: new Date(onsetAt + 8 * 3_600_000),
  };
  const alert = alertFor(event, { id: 'mon_example', name: 'Support replies', provider: 'anthropic', apiModel: 'claude-haiku-5-5' });
  return { alert, webhook: webhookBody(alert, event.id, event.createdAt), slack: slackBody(alert) };
}

export default function AlertsPage() {
  const { alert, webhook, slack } = exampleAlert();
  return (
    <>
      <JsonLd data={breadcrumbLd(docsSubCrumbs, { label: 'Alerts and webhooks', path: '/docs/alerts' })} />
      <ReadPage
        title="Alerts and webhooks"
        lede="What triggers an alert, what it says, and the exact payload your endpoint receives."
        breadcrumbs={docsSubCrumbs}
        meta={<span>Last updated {formatDay(PAGE_DATES.docs.updated)}</span>}
        rail={<DocsRail current="/docs/alerts" toc={TOC} />}
        railLabel="Docs"
      >
        <h2 id="when-alerts-are-sent">When alerts are sent</h2>
        <p>An alert is sent to every one of your channels when a run produces one of these events:</p>
        <ul>
          <li>
            <strong>Sustained change.</strong> The pass rate has moved and stayed moved, by more than normal run-to-run
            variation allows at your sensitivity. The alert gives the estimated start.
          </li>
          <li>
            <strong>Single-run anomaly.</strong> One run scored far outside the usual range: at medium sensitivity, the
            bar is set so that a model which never changes raises this alert about once in{' '}
            {fmt(monitorDetectConfig.periodsPerBudget / monitorSensitivity.medium)} runs. If later runs are back to
            normal, it was a one-off, such as a provider incident. The first run of a sharp drop raises it only if that
            run alone clears the bar, which is easier with more requests in a run and more earlier runs to compare with.
            A small or new monitor may hear nothing until the sustained-change alert, a few runs into the drop.
          </li>
          <li>
            <strong>Different served model.</strong> The provider reported a different model behind your model name
            than in the previous run.
          </li>
          <li>
            <strong>Failed runs.</strong> No request in a run succeeded. You hear about the first failure; if failures
            continue, the monitor is paused after {monitorRunConfig.failuresBeforePause} failed runs in a row and you get
            one more alert, so a broken key produces two messages, not one an hour.
          </li>
        </ul>
        <p>
          Each event goes to each channel at most once, even if a delivery is retried. How changes are decided is
          explained in <Link href="/docs#samples-schedule-sensitivity">samples, schedule and sensitivity</Link> and in the{' '}
          <Link href="/methodology#detector">methodology</Link>.
        </p>

        <h2 id="what-an-alert-contains">What an alert contains</h2>
        <p>
          Every alert has a title in plain words, a summary saying what to look at, a list of facts with the numbers
          behind it, and a link to the monitor. For a change, the facts are the pass rate before and after with sample
          sizes, the change with its 95% interval, the runs compared, the model, and the p-value.
        </p>
        <p>
          This example was produced by the same code that writes real alerts, from invented values: a monitor called
          &ldquo;Support replies&rdquo; whose pass rate fell from 93.0% to 81.0%.
        </p>
        <blockquote>
          <p>
            <strong>{alert.title}</strong>
          </p>
          <p>{alert.summary}</p>
          <ul>
            {alert.facts.map((f) => (
              <li key={f.label}>
                {f.label}: {f.value}
              </li>
            ))}
          </ul>
          <footer>Example with invented values, not a real measurement.</footer>
        </blockquote>

        <h2 id="webhook">Webhook payload</h2>
        <p>
          A webhook channel receives a <code>POST</code> with <code>Content-Type: application/json</code> and{' '}
          <code>User-Agent: {site.name}-Alerts</code>. Any 2xx response counts as delivered. The URL must be public HTTPS on
          the standard port (443), and redirects are never followed: a 3xx answer counts as a failed delivery. The
          request times out after 10 seconds and the response body is not read. The body has this shape:
        </p>
        <pre>
          <code>{`{
  "type": "alert" | "test",
  "eventId": string | null,   // null for test alerts
  "title": string,
  "summary": string,
  "facts": [{ "label": string, "value": string }],
  "url": string,              // the monitor's page
  "sentAt": string            // ISO 8601
}`}</code>
        </pre>
        <p>The example alert above, as a webhook body (invented values):</p>
        <pre>
          <code>{JSON.stringify(webhook, null, 2)}</code>
        </pre>
        <p>
          A test alert, sent from your account page, has <code>&quot;type&quot;: &quot;test&quot;</code> and{' '}
          <code>&quot;eventId&quot;: null</code>. The account page then reports only whether it was delivered and, if
          not, the HTTP status or the connection problem; your endpoint&rsquo;s response body is never read or shown. Use{' '}
          <code>eventId</code> to drop duplicates if your endpoint might see one twice.
        </p>

        <h2 id="slack">Slack</h2>
        <p>
          A Slack channel takes an incoming-webhook URL starting with <code>https://hooks.slack.com/services/</code>. The
          message has the title as a header, the summary, up to 10 facts as fields and a link to the monitor; its plain{' '}
          <code>text</code> field carries the title and summary for notifications. The example as Slack receives it:
        </p>
        <pre>
          <code>{JSON.stringify(slack, null, 2)}</code>
        </pre>

        <h2 id="email">Email</h2>
        <p>
          Email alerts go only to your account&rsquo;s own confirmed address, so the product cannot be used to mail anyone
          else. The subject is &ldquo;{site.name}: &rdquo; followed by the alert title; the body is the summary, the facts,
          the link and a line saying why you received it. Email alerts need email to be set up on the server; if it is
          not, the option is unavailable.
        </p>

        <DocsPager current="/docs/alerts" />
      </ReadPage>
    </>
  );
}
