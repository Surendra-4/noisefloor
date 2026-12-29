import type { Metadata } from 'next';
import Link from 'next/link';
import { monitorDetectConfig, monitorRunConfig, planLimits, runConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { PROVIDERS } from '@/core/providers/registry';
import { formatDay, formatPlural } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { matureRows, powerProfile } from '@/content/audit';
import { PAGE_DATES } from '@/content/dates';
import { checkLimits, fmt, monitorCostExample, monitorLevels, share, usd } from '@/content/numbers';
import { pageMetadata } from '../_lib/seo';
import { DocsPager, DocsRail } from './_nav';
import { PAGE } from './meta';

const DESCRIPTION = `Set up a private ${site.name} monitor on your own prompts and API key: prompts, checks, samples, schedule, sensitivity, baseline resets, limits and providers.`;

export const metadata: Metadata = pageMetadata({ title: PAGE.title, description: DESCRIPTION, path: '/docs' });

const TOC: TocEntry[] = [
  { id: 'what-a-monitor-does', label: 'What a monitor does' },
  { id: 'setup', label: 'Set up a monitor' },
  { id: 'choosing-prompts', label: 'Choosing prompts' },
  { id: 'samples-schedule-sensitivity', label: 'Samples, schedule, sensitivity' },
  { id: 'runs', label: 'How a run works' },
  { id: 'baseline', label: 'Baseline resets' },
  { id: 'costs', label: 'What it costs you' },
  { id: 'limits', label: 'Beta plan limits' },
  { id: 'providers', label: 'Supported providers' },
];

const providers = Object.values(PROVIDERS).filter((p) => p.wire !== 'mock' && !p.anonymous && !p.runnerOnly);
/** A rate-limit window in words: 60,000 → "minute", 86,400,000 → "24 hours". */
const span = (ms: number) => (ms === 60_000 ? 'minute' : ms % 3_600_000 === 0 ? formatPlural(ms / 3_600_000, 'hour') : formatPlural(Math.round(ms / 60_000), 'minute'));

export default function DocsPage() {
  const cost = monitorCostExample();
  const monitorPower = powerProfile('monitor');
  const tenPoints = monitorPower ? matureRows(monitorPower).find((r) => Math.abs(r.size - 0.1) < 1e-9) : undefined;
  return (
    <>
      <JsonLd data={breadcrumbLd([], { label: 'Docs', path: '/docs' })} />
      <ReadPage
        title={PAGE.h1}
        lede={PAGE.lede}
        meta={<span>Last updated {formatDay(PAGE_DATES.docs.updated)}</span>}
        rail={<DocsRail current="/docs" toc={TOC} />}
        railLabel="Docs"
      >
        <h2 id="what-a-monitor-does">What a monitor does</h2>
        <p>
          A monitor sends your prompts to one model on a schedule, grades every reply with checks you define, and alerts
          you when the pass rate moves by more than normal run-to-run variation. It uses the same detector as the public
          results, described in the <Link href="/methodology">methodology</Link>: one run is one period, and each prompt
          is an item compared only with itself.
        </p>
        <p>
          A monitor tells you that the model&rsquo;s behaviour on your prompts changed, when it started and by how much.
          It cannot tell you why. If nothing changed on your side, the model or its serving did.
        </p>

        <h2 id="setup">Set up a monitor</h2>
        <p>Setup takes a few minutes. You need an account and an API key from a supported provider.</p>
        <ol>
          <li>
            <strong>Create an account</strong> at <Link href="/signup">sign up</Link> and confirm your email address. When
            the site sends email, you cannot sign in or create a monitor until the address is confirmed, and confirming
            asks for your account password as well as the emailed link. Email alerts go only to a confirmed address.
          </li>
          <li>
            <strong>Add a provider key</strong> under <Link href="/account#keys">Account, Provider keys</Link>. The key is
            encrypted before it is stored, and only its last four characters are shown back to you.
          </li>
          <li>
            <strong>Add an alert channel</strong> under <Link href="/account#alerts">Account, Alert channels</Link>: your
            email, a Slack incoming webhook or an HTTPS webhook on the standard port. Every channel gets every alert. A test
            alert tells you whether your endpoint accepted it and the HTTP status it returned.
          </li>
          <li>
            <strong>Create the monitor</strong> from <Link href="/monitors">Monitors</Link>. Choose the provider, type the
            model name exactly as the provider&rsquo;s API expects it, pick the key, and optionally add a system prompt.
            Set the output token limit (up to {fmt(planLimits.maxOutputTokens)}), samples per prompt (1 to{' '}
            {planLimits.maxSamplesPerPrompt}), schedule and sensitivity.
          </li>
          <li>
            <strong>Add prompts and checks.</strong> Up to {planLimits.promptsPerMonitor} prompts, each up to{' '}
            {fmt(planLimits.maxPromptChars)} characters, each with {checkLimits.min} to {checkLimits.max} checks. See the{' '}
            <Link href="/docs/checks">check reference</Link>.
          </li>
          <li>
            <strong>Run it once by hand</strong> and read the replies. If a check fails on a reply you consider correct,
            fix the check now, before the baseline forms.
          </li>
          <li>
            <strong>Let it calibrate.</strong> The first {monitorDetectConfig.minBaseline} completed runs set the
            baseline and cannot raise a change alert. From the next run on, each run is compared with up to the{' '}
            {monitorDetectConfig.maxBaseline} most recent normal runs.
          </li>
        </ol>

        <h2 id="choosing-prompts">Choosing prompts</h2>
        <p>
          Choose prompts your product actually sends and whose correct answer you can check mechanically. A good monitor
          prompt has a reply that is clearly right or clearly wrong.
        </p>
        <ul>
          <li>Copy real requests, with real formatting. A tidied-up prompt tests a different thing.</li>
          <li>
            Prefer prompts that pass most of the time but not always. A prompt that always passes can only show a drop;
            one that always fails shows nothing.
          </li>
          <li>Cover the behaviours you depend on: the JSON shape, the refusal you do or do not want, the length limit.</li>
          <li>
            Keep the set stable. Changing a prompt&rsquo;s text or checks makes it a new prompt with no history; the old
            one is archived.
          </li>
        </ul>

        <h2 id="samples-schedule-sensitivity">Samples, schedule and sensitivity</h2>
        <p>
          These three settings trade detection speed against false alarms and cost. More samples per run make each run
          more precise and catch smaller changes sooner; they also multiply the calls on your bill. An hourly schedule
          notices a change in hours rather than days, and also makes 24 times as many calls.
        </p>
        <p>
          During the beta, hourly is an upper limit and not a promise. The job that runs monitors is started by
          GitHub&rsquo;s free scheduler. It is asked to start every hour; it started 5 times on 26 December 2026 and 4
          times on 27 December. An hourly monitor runs each time that job starts, so for now expect a few runs a day
          from it. A daily monitor still runs once a day, up to a few hours after it falls due.
        </p>
        <p>
          Sensitivity sets the false-alarm budget, counted per 1,000 runs of a monitor whose model never changes.
          Sustained-change alerts and single-run alerts each have this budget. Because the budget is per run, an hourly
          monitor reaches 1,000 runs far sooner than a daily one:
        </p>
        <ProseTable caption="False-alarm budget by sensitivity">
          <thead>
            <tr>
              <th scope="col">Sensitivity</th>
              <th scope="col" data-num>
                False alarms per 1,000 runs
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
              <th scope="col" data-num>
                Threshold h
              </th>
            </tr>
          </thead>
          <tbody>
            {monitorLevels.map((l) => (
              <tr key={l.level}>
                <th scope="row">{l.level[0].toUpperCase() + l.level.slice(1)}</th>
                <td data-num>{fmt(l.perThousand, l.perThousand % 1 ? 1 : 0)}</td>
                <td data-num>{fmt(l.arl0Runs)}</td>
                <td data-num>{fmt(l.arl0DaysHourly)}</td>
                <td data-num>{fmt(l.arl0DaysDaily)}</td>
                <td data-num>{fmt(l.h, 2)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          Higher sensitivity flags real changes sooner and raises more false alarms. Medium is a reasonable start; pick
          low if a false alarm would wake someone up, high if a missed change costs more than a wasted look.
          {tenPoints && tenPoints.delay.median !== null
            ? ` In the detector's simulation audit, a small simulated monitor on medium sensitivity${tenPoints.startsAfter ? `, with ${tenPoints.startsAfter} runs of history,` : ''} flagged a sustained 10-point drop in ${share(tenPoints.detectionProbability)} of trials within ${monitorPower!.followUpPeriods} runs, after a median of ${formatPlural(tenPoints.delay.median, 'run')}.`
            : ''}{' '}
          Smaller changes take longer, and a monitor with few prompts and samples cannot see small changes at all.
          Detection is slowest early in a baseline, including right after a reset or a flagged
          change, because the monitor does not yet know its own normal range well; the{' '}
          <Link href="/methodology#audit-delays">audit</Link> shows by how much.
        </p>

        <h2 id="runs">How a run works</h2>
        <p>
          Each run sends every active prompt the chosen number of times on your key and grades every reply. A run has
          a hard limit of {fmt(monitorRunConfig.deadlineMs / 1000)} seconds; requests still unsent at the limit are recorded as not
          sent. A failed request is never a failed check: errors are kept out of the pass rate.
        </p>
        <ul>
          <li>
            A run in which fewer than {share(runConfig.minValidShare)} of requests succeeded is shown but treated as a gap
            by the detector.
          </li>
          <li>
            A run in which no request succeeded is marked failed, with the provider&rsquo;s reason. You are alerted on
            the first failure; after {monitorRunConfig.failuresBeforePause} failed runs in a row, the monitor is paused and you get one more alert.
          </li>
          <li>
            Where the provider reports which model served a reply, that id is recorded. If it differs from the previous run&rsquo;s,
            you get a served-model alert.
          </li>
          <li>
            Full replies and per-check results are kept for the {monitorRunConfig.sampleRetentionRuns} most recent runs;
            older runs keep their pass counts, so charts and change detection are unaffected.
          </li>
          <li>
            Manual runs are limited to{' '}
            {monitorRunConfig.manualPerMonitor.limit === 1 ? 'one' : fmt(monitorRunConfig.manualPerMonitor.limit)} per
            monitor every {span(monitorRunConfig.manualPerMonitor.windowMs)} and{' '}
            {fmt(monitorRunConfig.manualPerUser.limit)} per account every {span(monitorRunConfig.manualPerUser.windowMs)}.
          </li>
        </ul>

        <h2 id="baseline">Baseline resets</h2>
        <p>
          The baseline is reset automatically when you change the provider, the model name, the system prompt or the
          output token limit, because earlier runs measured something else. Renaming or reordering prompts does not reset
          it; editing a prompt&rsquo;s text or checks replaces that one prompt.
        </p>
        <p>
          After a real change you can also reset it yourself with <strong>Reset baseline</strong> on the monitor&rsquo;s
          page. That accepts the model&rsquo;s current behaviour as normal: the next {monitorDetectConfig.minBaseline}{' '}
          runs form a new baseline, and later runs are compared only with them. The detector also starts a new baseline
          by itself after it confirms a sustained change.
        </p>

        <h2 id="costs">What it costs you</h2>
        <p>
          Monitors are free during the beta, and every call goes on your own provider bill. The number of calls is prompts
          &times; samples per prompt &times; runs.
        </p>
        <p>
          The largest beta monitor, {cost.prompts} prompts &times; {cost.samples} samples, run hourly, makes{' '}
          {cost.prompts} &times; {cost.samples} &times; {cost.runsPerDay} = {fmt(cost.callsPerDay)} calls a day. Assuming
          about {cost.inputTokens} input and {cost.outputTokens} output tokens per call on {cost.model.name} at its{' '}
          <a href={cost.model.pricing!.source}>list price</a> of {usd(cost.model.pricing!.inputPerMTok)} per million input
          tokens and {usd(cost.model.pricing!.outputPerMTok)} per million output tokens, one call costs about{' '}
          {usd(cost.perCall, 5)}, a day about {usd(cost.perDay)} and 30 days about {usd(cost.per30Days)}. Run daily, the
          same monitor makes {fmt(cost.dailyScheduleCallsPerDay)} calls a day. Your token counts and your
          provider&rsquo;s prices set the real figure.
        </p>

        <h2 id="limits">Beta plan limits</h2>
        <ProseTable caption="Limits of the free beta plan" dense>
          <tbody>
            <tr>
              <th scope="row">Monitors</th>
              <td data-num>{planLimits.monitors}</td>
            </tr>
            <tr>
              <th scope="row">Prompts per monitor</th>
              <td data-num>{planLimits.promptsPerMonitor}</td>
            </tr>
            <tr>
              <th scope="row">Samples per prompt per run</th>
              <td data-num>{planLimits.maxSamplesPerPrompt}</td>
            </tr>
            <tr>
              <th scope="row">Characters per prompt</th>
              <td data-num>{fmt(planLimits.maxPromptChars)}</td>
            </tr>
            <tr>
              <th scope="row">Output tokens per reply</th>
              <td data-num>{fmt(planLimits.maxOutputTokens)}</td>
            </tr>
            <tr>
              <th scope="row">Stored provider keys</th>
              <td data-num>{planLimits.providerKeys}</td>
            </tr>
            <tr>
              <th scope="row">Alert channels</th>
              <td data-num>{planLimits.alertChannels}</td>
            </tr>
          </tbody>
        </ProseTable>

        <h2 id="providers">Supported providers</h2>
        <p>
          A monitor calls one of these providers directly. You pick from the list; you never type an API address. Models
          made by other companies can often be reached through OpenRouter, Groq or Together AI.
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

        <DocsPager current="/docs" />
      </ReadPage>
    </>
  );
}
