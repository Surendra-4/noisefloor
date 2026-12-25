import type { Metadata } from 'next';
import Link from 'next/link';
import { monitorDetectConfig, planLimits } from '@/config/monitoring';
import { site } from '@/config/site';
import { LinkButton } from '@/components/Button';
import { formatDay } from '@/components/format';
import { ArrowRightIcon } from '@/components/icons';
import { breadcrumbLd, JsonLd, organization } from '@/components/read/JsonLd';
import { ProseTable, ReadPage } from '@/components/read/ReadPage';
import { PAGE_DATES } from '@/content/dates';
import { fmt, monitorCostExample, monitorLevels } from '@/content/numbers';
import { PLAN_ROWS } from '@/content/pricing';
import { keyProviders } from '@/server/accounts/keys';
import { isEmailConfigured } from '@/server/email';
import { SCHEDULES } from '@/server/monitors/input';
import { pageMetadata } from '../_lib/seo';
import styles from './private-monitors.module.css';

const TITLE = 'Private monitors for your own prompts';
/** Also the share image's sentence (opengraph-image.tsx). */
const LEDE = 'Free during the beta. You need an account and an API key from one of the supported providers, and setup takes a few minutes.';

export const metadata: Metadata = pageMetadata({
  title: 'Private LLM monitors: alerts when your model API changes',
  absolute: true,
  description:
    'Run your own prompts against the model you depend on, on your own API key, and get an alert when results change by more than normal variation. Free in beta.',
  path: '/private-monitors',
});

/** The providers a user can add a key for, as the server accepts them, less the simulated one (development only). */
const providers = keyProviders.filter((p) => p.wire !== 'mock');

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Small counts in words, as running text writes them: 10 → "ten"; 12 → "12". */
const inWords = (n: number) => WORDS[n] ?? fmt(n);
const and = (xs: readonly string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(xs);
const or = (xs: readonly string[]) => new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(xs);
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A false-alarm budget per 1,000 runs, as the docs print it: 0.5, 2, 8. */
const budget = (x: number) => fmt(x, x % 1 ? 1 : 0);

export default function PrivateMonitorsPage() {
  const cost = monitorCostExample();
  const callsPerRun = cost.prompts * cost.samples;
  const emailOn = isEmailConfigured();
  const appLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': `${site.url}/private-monitors#app`,
    name: `${site.name} private monitors`,
    url: `${site.url}/private-monitors`,
    description:
      'Scheduled tests of your own prompts against a model API on your own provider key, with an alert when results change by more than normal run-to-run variation.',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any, in a web browser',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      description: 'Free during the beta. Model API calls are billed by your own provider.',
    },
    featureList: [
      `Up to ${planLimits.monitors} monitors`,
      `Up to ${planLimits.promptsPerMonitor} prompts per monitor`,
      `${capitalise(or(SCHEDULES))} schedule`,
      // Email is a channel only where the server can send it (`isEmailConfigured`), as the account page says.
      emailOn ? 'Alerts by email, Slack or webhook' : 'Alerts by Slack or webhook',
    ],
    provider: { '@type': 'Organization', '@id': organization['@id'], name: site.name, url: site.url },
  };

  return (
    <>
      <JsonLd data={appLd} />
      <JsonLd data={breadcrumbLd([], { label: 'Private monitors', path: '/private-monitors' })} />
      <ReadPage
        title={TITLE}
        lede={LEDE}
        meta={<span>Last updated {formatDay(PAGE_DATES.privateMonitors.updated)}</span>}
      >
        <h2 id="what-is-a-private-monitor">What is a private monitor?</h2>
        <p>
          A private monitor sends your own prompts to the model you depend on, on a schedule, and alerts you when the
          results change by more than normal run-to-run variation. You write the prompts and the pass rules. It runs on
          your own provider API key and uses the <Link href="/methodology">same detector</Link> as the public results.
        </p>

        <h2 id="providers">Which providers and models can it watch?</h2>
        <p>
          A monitor can call {inWords(providers.length)} {providers.length === 1 ? 'provider' : 'providers'} directly:{' '}
          {and(providers.map((p) => p.label))}. You pick the provider and type the model name as its API expects it, so
          a monitor can watch models that the <Link href="/models">public results</Link> do not cover.
        </p>
        <ProseTable caption="Providers a monitor can call" wide>
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">API address</th>
              <th scope="col">Get a key</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.label}</th>
                {/* Addresses stay on one line; on a phone the table scrolls sideways instead. */}
                <td data-nowrap>
                  <code>{p.baseUrl}</code>
                </td>
                <td data-nowrap>
                  <a href={p.keysUrl}>{new URL(p.keysUrl).hostname}</a>
                </td>
              </tr>
            ))}
          </tbody>
        </ProseTable>

        <h2 id="false-alarms">How often does it raise a false alarm?</h2>
        <p>
          You choose. Each monitor has a sensitivity that sets its false-alarm budget per{' '}
          {fmt(monitorDetectConfig.periodsPerBudget)} runs:{' '}
          {and(monitorLevels.map((l) => `${budget(l.perThousand)} at ${l.level}`))}. Higher sensitivity flags a real
          change sooner and raises more false alarms. The first {monitorDetectConfig.minBaseline} completed runs form the
          baseline and cannot raise a change alert.
        </p>
        <ProseTable caption="False-alarm budget by sensitivity">
          <thead>
            <tr>
              <th scope="col">Sensitivity</th>
              <th scope="col" data-num>
                False alarms per {fmt(monitorDetectConfig.periodsPerBudget)} runs
              </th>
              <th scope="col" data-num>
                Average runs between false alarms
              </th>
              <th scope="col" data-num>
                Hourly: days between
              </th>
              <th scope="col" data-num>
                Daily: days between
              </th>
            </tr>
          </thead>
          <tbody>
            {monitorLevels.map((l) => (
              <tr key={l.level}>
                <th scope="row">{capitalise(l.level)}</th>
                <td data-num>{budget(l.perThousand)}</td>
                <td data-num>{fmt(l.arl0Runs)}</td>
                <td data-num>{fmt(l.arl0DaysHourly)}</td>
                <td data-num>{fmt(l.arl0DaysDaily)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>Sustained-change alerts and single-run alerts each have this budget.</p>

        <h2 id="cost">What does it cost?</h2>
        <p>
          The <Link href="/pricing">beta plan</Link> is free. Every call a monitor makes goes on your own provider bill,
          and the number of calls is prompts &times; samples per prompt &times; runs. The largest beta monitor,{' '}
          {cost.prompts} prompts with {cost.samples} samples each, makes {fmt(callsPerRun)} calls per run:{' '}
          {fmt(callsPerRun)} a day on a daily schedule, {fmt(cost.callsPerDay)} hourly.
        </p>

        <h2 id="build-pipeline">How is this different from tests in a build pipeline?</h2>
        <p>
          Tests in a build pipeline run when your code changes. A monitor runs on a schedule, so it also sees changes that
          happen on the provider&rsquo;s side while your code stays the same. It tells you that results on your prompts
          moved, when and by how much; it cannot tell you why.
        </p>

        <h2 id="beta-limits">Limits of the beta plan</h2>
        <ProseTable caption="Beta plan limits" dense>
          <tbody>
            {PLAN_ROWS.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td data-num>{value}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          {emailOn
            ? 'Alerts go to your confirmed email address, a Slack incoming webhook or an HTTPS webhook.'
            : 'Alerts go to a Slack incoming webhook or an HTTPS webhook. Email alerts are not available yet.'}
        </p>
      </ReadPage>

      {/* The page's one primary action. Outside the reading column, whose link styles would recolour a button. */}
      <div className={`page ${styles.actions}`}>
        <LinkButton href="/signup" size="lg" icon={<ArrowRightIcon size={18} />}>
          Create account
        </LinkButton>
        <LinkButton href="/docs" variant="secondary" size="lg">
          Read the docs
        </LinkButton>
      </div>
    </>
  );
}
