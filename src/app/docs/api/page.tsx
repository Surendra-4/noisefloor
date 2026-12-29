import type { Metadata } from 'next';
import Link from 'next/link';
import { METRICS, METRIC_KEYS } from '@/config/metrics';
import { TRACKED_MODELS } from '@/config/models';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { PAGE_DATES } from '@/content/dates';
import { pageMetadata } from '../../_lib/seo';
import { CACHE_SECONDS } from '../../api/v1/_respond';
import { DocsPager, DocsRail, docsSubCrumbs } from '../_nav';

const DESCRIPTION = `The free, read-only ${site.name} data API: every tracked model's daily readings and every detected change as JSON, plus an Atom feed of flags.`;

export const metadata: Metadata = pageMetadata({
  title: 'Public data API: AI model readings as JSON',
  description: DESCRIPTION,
  path: '/docs/api',
  image: '/docs/opengraph-image',
});

/** The examples name a model the site really tracks, so an example path never points at a missing page. */
const EXAMPLE_MODEL = TRACKED_MODELS.find((m) => !m.simulated);

const TOC: TocEntry[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'models', label: 'List models' },
  { id: 'model', label: 'One model' },
  { id: 'changes', label: 'Changes' },
  { id: 'feed', label: 'Change feed' },
  { id: 'units', label: 'Units and conventions' },
  { id: 'fields', label: 'Field reference' },
];

const UNIT_TEXT: Record<string, string> = {
  share: 'fraction from 0 to 1',
  ms: 'milliseconds',
  tokens_per_s: 'tokens per second',
  tokens: 'tokens',
  usd_per_1k: 'US dollars per 1,000 answers',
};

function Fields({ caption, rows }: { caption: string; rows: Array<[string, string]> }) {
  return (
    <ProseTable caption={caption}>
      <thead>
        <tr>
          <th scope="col">Field</th>
          <th scope="col">Meaning</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([field, meaning]) => (
          <tr key={field}>
            <th scope="row">
              <code>{field}</code>
            </th>
            <td>{meaning}</td>
          </tr>
        ))}
      </tbody>
    </ProseTable>
  );
}

export default function ApiDocsPage() {
  const base = site.url;
  return (
    <>
      <JsonLd data={breadcrumbLd(docsSubCrumbs, { label: 'Public data API', path: '/docs/api' })} />
      <ReadPage
        title="Public data API"
        lede="Every public reading and every flag, as JSON. Free, read-only, no key."
        breadcrumbs={docsSubCrumbs}
        meta={<span>Last updated {formatDay(PAGE_DATES.docs.updated)}</span>}
        rail={<DocsRail current="/docs/api" toc={TOC} />}
        railLabel="Docs"
      >
        <h2 id="overview">Overview</h2>
        <p>
          The API serves the same data as the public pages. It needs no key, answers <code>GET</code> requests only, and
          allows requests from any origin. The data changes once a day, after the daily run, so responses may be cached:
          for up to {CACHE_SECONDS.browser / 60} minutes by browsers and up to {CACHE_SECONDS.shared / 60} minutes by shared caches.
        </p>
        <p>
          Models whose <code>simulated</code> field is <code>true</code> are demonstration data from a test provider, not
          measurements of any real model. Filter them out unless you want them.
        </p>

        <h2 id="models">List models</h2>
        <p>
          <code>GET /api/v1/models</code> returns every tracked model with its latest readings, the last day with a
          completed run, and the suite in use.
        </p>
        <pre>
          <code>{`curl ${base}/api/v1/models

{
  "lastRunDay": "YYYY-MM-DD" | null,
  "suite": { "version": string, "items": number, "repsPerItem": number },
  "models": [ ModelSummary, … ]
}`}</code>
        </pre>

        <h2 id="model">One model</h2>
        <p>
          <code>GET /api/v1/models/{'{provider}'}/{'{model}'}</code> returns one model&rsquo;s full daily series for
          every metric, per-category quality, every flagged change, per-item results over the last 30 tracked days, and
          its detection power: a best-case estimate of how many days a sustained quality drop of a given size would take
          to flag, which the simulated delays in the <Link href="/methodology#audit-delays">audit</Link> exceed. The path is the model&rsquo;s id
          {EXAMPLE_MODEL ? (
            <>
              , as in <code>/api/v1/models/{EXAMPLE_MODEL.id}</code> for {EXAMPLE_MODEL.name}
            </>
          ) : null}
          . An unknown id returns <code>404</code> with <code>{'{ "error": string }'}</code>.
        </p>
        <pre>
          <code>{`{
  "summary": ModelSummary,
  "suiteVersion": string,
  "series": { "quality": [MetricPoint, …], "refusal": […], … },
  "categories": [{ "category": string, "series": [MetricPoint, …] }],
  "changes": [ChangeSummary, …],          // newest first
  "items": [{ "itemId", "category", "n", "passes", "refusals" }],
  "power": { "sePerDay": number, "delays": [{ "shift", "expectedDays" }] } | null,
  "harnessChanges": ["YYYY-MM-DD", …]     // days a new suite version began
}`}</code>
        </pre>

        <h2 id="changes">Changes</h2>
        <p>
          <code>GET /api/v1/changes</code> returns flagged changes, newest first, as{' '}
          <code>{'{ "changes": [ChangeSummary, …] }'}</code>. Optional query parameters:
        </p>
        <ul>
          <li>
            <code>model</code>: a model id{EXAMPLE_MODEL ? <> such as <code>{EXAMPLE_MODEL.id}</code></> : null}.
          </li>
          <li>
            <code>kind</code>: <code>shift</code> (sustained change), <code>anomaly</code> (one day) or{' '}
            <code>alias</code> (the provider re-pointed the model name).
          </li>
          <li>
            <code>limit</code>: a whole number from 1 to 500; the default is 500.
          </li>
        </ul>
        <p>
          An invalid <code>kind</code> or <code>limit</code> returns <code>400</code> with an <code>error</code> message. An unknown
          <code>model</code> returns <code>404</code>, as does any path under <code>/api/v1/</code> that does not exist, both
          with a JSON <code>error</code> message.
        </p>
        <pre>
          <code>{`curl "${base}/api/v1/changes?kind=shift&limit=20"`}</code>
        </pre>

        <h2 id="feed">Change feed</h2>
        <p>
          <a href="/changes.xml">
            <code>/changes.xml</code>
          </a>{' '}
          is an Atom feed of the latest flagged changes, one entry per change, linking to its page. Simulated models are
          marked in each entry&rsquo;s summary. Any feed reader can follow it.
        </p>

        <h2 id="units">Units and conventions</h2>
        <ul>
          <li>Days are UTC dates written <code>YYYY-MM-DD</code>.</li>
          <li>
            Shares are fractions from 0 to 1, so a quality of 0.873 is 87.3%. A change in a share is in the same unit:
            &minus;0.042 is 4.2 percentage points down.
          </li>
          <li>Intervals are 95% intervals.</li>
          <li>Missing values are <code>null</code>, never 0.</li>
        </ul>
        <ProseTable caption="Metric keys and units">
          <thead>
            <tr>
              <th scope="col">Key</th>
              <th scope="col">Metric</th>
              <th scope="col">Unit</th>
            </tr>
          </thead>
          <tbody>
            {METRIC_KEYS.map((k) => (
              <tr key={k}>
                <th scope="row">
                  <code>{k}</code>
                </th>
                <td>{METRICS[k].description}</td>
                <td>{UNIT_TEXT[METRICS[k].unit]}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>

        <h2 id="fields">Field reference</h2>
        <Fields
          caption="ModelSummary"
          rows={[
            ['id', 'Model id, "provider/model"; the page is /models/{id}.'],
            ['name, vendor, provider, apiModel', 'Display name, the company that made the model, the provider that serves it, and the model name sent to its API.'],
            ['pinned', 'True only where the provider states the id is a fixed snapshot.'],
            ['simulated', 'True for demonstration models; their numbers are not real measurements.'],
            ['active', 'False when the model is no longer tracked; its history stays.'],
            ['status', 'no_data, calibrating, stable, watching or changed.'],
            ['daysSinceChange', 'Whole days since the last behaviour change, or since tracking began if there was none.'],
            ['neverChanged', 'True when daysSinceChange counts from the first tracked day.'],
            ['firstDay, lastDay', 'First and latest day with data.'],
            ['latest', 'The latest MetricPoint for each metric key, or null.'],
            ['qualityTrace', 'Daily quality for the last 30 tracked days: day, value, anomaly.'],
            ['lastChange', 'The behaviour change daysSinceChange counts from, as a ChangeSummary, or null.'],
            ['servedModel', 'The model id the provider reported on the latest day.'],
          ]}
        />
        <Fields
          caption="MetricPoint"
          rows={[
            ['day', 'UTC day.'],
            ['value', "The day's value in the metric's unit."],
            ['ciLow, ciHigh', '95% interval for rate metrics; null otherwise.'],
            ['n', 'Valid samples behind the value.'],
            ['baseline', 'The level the day was compared with; null while calibrating, and always for cost and error_rate.'],
            ['z', "The day's score against its baseline, after allowing for extra day-to-day variation."],
            ['state', 'calibrating, stable, watching, alarm or insufficient (too few valid samples). cost and error_rate are not checked for change: theirs is only stable or insufficient.'],
            ['anomaly', 'True when the day was flagged as a one-day anomaly.'],
          ]}
        />
        <Fields
          caption="ChangeSummary"
          rows={[
            ['id', 'The change page is /changes/{id}.'],
            ['modelId, modelName, vendor, simulated', 'The model the change belongs to.'],
            ['metric', 'The metric key that changed. Alias re-points are filed under quality.'],
            ['kind', 'shift, anomaly or alias.'],
            ['direction', 'up or down; null for alias.'],
            ['onsetDay, detectedDay', 'Estimated first day of the change, and the day it was flagged.'],
            ['before, after, delta', 'Baseline level, level since onset, and after − before, in the metric’s unit.'],
            ['ciLow, ciHigh', '95% interval for delta.'],
            ['pValue, z', 'Strength of the evidence.'],
            ['nBefore, nAfter', 'Samples behind before and after.'],
          ]}
        />
        <p>
          The <Link href="/methodology">methodology</Link> explains how every one of these numbers is computed.
        </p>

        <DocsPager current="/docs/api" />
      </ReadPage>
    </>
  );
}
