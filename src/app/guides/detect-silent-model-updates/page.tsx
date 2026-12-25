import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { changeTitle } from '@/components/changes/describe';
import { formatDay, formatPlural } from '@/components/format';
import { articleLd, breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { References, Src } from '@/components/read/Sources';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { matureRows, powerProfile } from '@/content/audit';
import { publicCoverage } from '@/content/coverage';
import { PAGE_DATES } from '@/content/dates';
import { fmt, publicDetection as d, share } from '@/content/numbers';
import { EXAMPLES, HIDDEN_DROP, P, pts } from '@/content/sample-size';
import { loadChanges, loadSiteSummary } from '@/app/_lib/data';
import { pageMetadata } from '@/app/_lib/seo';
import { SampleSizeTable } from '../llm-eval-sample-size/SampleSizeTable';
import { trackedIds } from '../model-aliases-and-pinned-versions/model-ids';
import { GUIDE } from './meta';

const dates = PAGE_DATES.guideDetect;
const crumbs = [{ href: '/guides', label: 'Guides' }];
const CHANGE_HEADING = `What does a detected change look like on ${site.name}?`;

export const metadata: Metadata = pageMetadata({
  title: GUIDE.title,
  absolute: true,
  description: GUIDE.description,
  path: GUIDE.path,
  type: 'article',
});

const TOC: TocEntry[] = [
  { id: 'what-is-a-silent-model-update', label: 'What is a silent model update?' },
  { id: 'why-two-answers-are-not-enough', label: 'Why two answers are not enough' },
  { id: 'how-to-detect', label: 'How to detect one' },
  { id: 'how-many-prompts-and-runs', label: 'How many prompts and runs' },
  { id: 'detected-change', label: 'What a detected change looks like' },
  { id: 'cheap-signals', label: 'Cheap signals worth watching' },
  { id: 'what-a-monitor-cannot-see', label: 'What an API monitor cannot see' },
  { id: 'sources', label: 'Sources' },
];

/** The detection routine, in the order it is set up. */
const STEPS: ReactNode[] = [
  'Record the model id the API reports with every reply.',
  'Fix 20 to 100 prompts taken from real work, and never edit them.',
  'Write the pass rule before reading any answer: an exact value, a JSON field, a length limit.',
  'Send each prompt several times per run, with the provider’s default settings.',
  'Let the first runs form a baseline, so the normal range is known before anything is judged.',
  <>
    Add up evidence across runs with a sequential test such as a <Link href="/glossary#cusum">CUSUM</Link>, with its
    threshold set from the number of false alarms you will accept.
  </>,
  'Log your own changes (system prompt, library, output limit) and start a new baseline after each.',
];
const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** A size of simulated drop in pass rate, in points. */
const points = (size: number) => formatPlural(size * 100, 'point');

export default async function DetectGuidePage() {
  // Cached reads ('use cache' in app/_lib/data.ts), the same ones the home page and change log use.
  const [summary, changes] = await Promise.all([loadSiteSummary(), loadChanges()]);
  const coverage = publicCoverage(summary);
  const tested = trackedIds(summary.models);
  const example = tested.find((m) => m.latest.quality !== null);
  const latestChange = changes.find((c) => !c.simulated);
  const pub = powerProfile('public');
  const delays = pub ? matureRows(pub) : [];
  const history = delays[0]?.startsAfter;
  const [smallest] = EXAMPLES;

  return (
    <>
      <JsonLd
        data={articleLd({ headline: GUIDE.title, description: GUIDE.description, path: GUIDE.path, published: dates.published, modified: dates.updated })}
      />
      <JsonLd data={breadcrumbLd(crumbs, { label: GUIDE.h1, path: GUIDE.path })} />
      <ReadPage
        title={GUIDE.h1}
        lede={GUIDE.lede}
        breadcrumbs={crumbs}
        meta={<span>Last updated {formatDay(dates.updated)}</span>}
        toc={TOC}
      >
        <h2 id="what-is-a-silent-model-update">What is a silent model update?</h2>
        <p>
          A silent model update is a change in how a hosted model answers that arrives with no new model name and no
          notice. The cause can be{' '}
          <Link href="/guides/did-chatgpt-get-dumber#gemini-2-5-pro-2025">new weights behind an alias</Link>, a change to
          the <Src id="anthropicModelIds">servers around the model</Src>, or a{' '}
          <Src id="gao2025">cheaper variant of the same model</Src>. Your code and prompts stay the same, and the results
          move.
        </p>
        <p>
          From outside, the timing is hard to know. Chen, Zaharia and Zou, who compared two releases of GPT-3.5 and GPT-4
          in 2023, wrote that <Src id="chen2023">&ldquo;when and how these models are updated over time is opaque&rdquo;</Src>
          . Gao, Liang and Guestrin note that API providers{' '}
          <Src id="gao2025">&ldquo;may quantize, watermark, or finetune&rdquo;</Src> a model. Anthropic&rsquo;s
          documentation says the weights behind one of its model IDs are fixed,{' '}
          <Src id="anthropicModelIds">
            &ldquo;but the serving infrastructure around the model can change over time&rdquo;
          </Src>
          .
        </p>

        <h2 id="why-two-answers-are-not-enough">
          Why can&rsquo;t I compare two answers to see whether the model changed?
        </h2>
        <p>
          Because the same prompt returns different answers from run to run, one changed answer shows nothing. In one test,{' '}
          <Src id="thinkingMachines">1,000 runs of a single prompt at temperature 0 gave 80 different completions</Src>. A
          real change shows up as a shift in pass rates across many prompts and several runs, measured against how much
          those rates normally move.
        </p>
        <p>
          The spread shows up in scores too. Testing settings meant to be deterministic, Atil and colleagues report{' '}
          <Src id="atil2025">&ldquo;accuracy variations up to 15% across naturally occurring runs&rdquo;</Src>. This is{' '}
          <Link href="/glossary#run-to-run-variation">run-to-run variation</Link>, and the guide to{' '}
          <Link href="/guides/llm-eval-sample-size">eval sample sizes</Link> shows how large it is for the models{' '}
          {site.name} tracks.
        </p>

        <h2 id="how-to-detect">How do I detect a silent model update?</h2>
        <p>
          Send a fixed set of prompts on a schedule, grade each reply with a rule that needs no judgement, and compare every
          run with the model&rsquo;s own recent runs. Flag a change only when the difference is larger than the usual
          run-to-run movement and it lasts. {COUNT_WORDS[STEPS.length] ?? fmt(STEPS.length)} steps cover it.
        </p>
        <ol>
          {STEPS.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <p>
          <Src id="kubler2026">Kübler and colleagues</Src> test for a drop by comparing two models&rsquo; scores on each
          question rather than in total, with McNemar&rsquo;s test and a controlled rate of false positives.{' '}
          <Src id="miller2024">Miller</Src> gives the formulas for error bars on eval scores and for planning an eval. The
          CUSUM goes back to <Src id="page1954">Page in 1954</Src>. For the public results, the alarm threshold is set so
          that all tracked models together expect about {formatPlural(d.falseAlarmsPerYear, 'false sustained-change flag')}{' '}
          a year; the <Link href="/methodology#thresholds">methodology</Link> shows how.
        </p>

        <h2 id="how-many-prompts-and-runs">How many prompts and runs does it take?</h2>
        <p>
          It depends on the size of change you need to see. With {fmt(smallest.n)} answers on each side and an{' '}
          {fmt(P * 100)}% pass rate, the 95% margin of error on the difference is about {pts(smallest.margin)}, so a{' '}
<span data-nowrap>{fmt(HIDDEN_DROP * 100)}-point</span> drop is invisible. Four times as many answers halves the margin.
        </p>
        <SampleSizeTable />
        <p>
          The guide to <Link href="/guides/llm-eval-sample-size">how many samples an LLM eval needs</Link> works through
          the arithmetic, with the error bar on a single pass rate and two recent days for each model {site.name} tracks.
        </p>

        <h2 id="detected-change">{CHANGE_HEADING}</h2>
        {latestChange ? (
          <p>
            The most recent flag is{' '}
            <Link href={`/changes/${latestChange.id}`}>{changeTitle(latestChange)}</Link>, on{' '}
            {formatDay(latestChange.detectedDay)}. Its page sets out the evidence, and the{' '}
            <Link href="/changes">change log</Link> lists every flag.
          </p>
        ) : coverage.since ? (
          <p>
            Nothing has been flagged yet. {site.name} began tracking {formatPlural(tested.length, 'model API')} on{' '}
            {formatDay(coverage.since)}, and its detector needs {detectConfig.minBaselineRate} valid days for a model before
            it can flag a change. When it does, the change page gives the size, a 95% interval, the sample sizes and the
            questions that moved most.
          </p>
        ) : (
          <p>
            Nothing has been flagged yet, and no real model has been measured. The detector needs{' '}
            {detectConfig.minBaselineRate} valid days for a model before it can flag a change.
          </p>
        )}
        {delays.length > 0 && pub ? (
          <>
            <p>
              How soon a change is flagged depends on its size. In simulations of the public suite
              {history ? `, with ${formatPlural(history, 'day')} of history before the change began` : ''}:
            </p>
            <ProseTable caption="Simulated time to flag a sustained drop in pass rate, public suite" dense>
              <thead>
                <tr>
                  <th scope="col">Sustained drop</th>
                  <th scope="col" data-num>
                    Flagged within {pub.followUpPeriods} days
                  </th>
                  <th scope="col" data-num>
                    Median delay, days
                  </th>
                </tr>
              </thead>
              <tbody>
                {delays.map((r) => (
                  <tr key={r.size}>
                    <th scope="row">{points(r.size)}</th>
                    <td data-num>{share(r.detectionProbability)}</td>
                    <td data-num>{r.delay.median ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </ProseTable>
            <p>
              A change that begins in a model&rsquo;s first weeks is flagged later, or not at all. The{' '}
              <Link href="/methodology#audit-delays">detector audit</Link> has the full figures.
              {example ? (
                <>
                  {' '}
                  Each model page shows where its own detector stands, for example{' '}
                  <Link href={`/models/${example.id}`}>{example.name}</Link>.
                </>
              ) : null}
            </p>
          </>
        ) : null}

        <h2 id="cheap-signals">Which cheap signals are worth watching?</h2>
        <p>
          Two signals cost almost nothing.{' '}
          <Link href="/guides/model-aliases-and-pinned-versions#notice-alias-moves">The model id returned with each reply</Link>{' '}
          shows when an alias starts serving a different model. Where an API returns token log-probabilities, tracking them
          over repeated one-token requests can reveal small changes: <Src id="chauvin2026">a 2026 study</Src> detected
          changes as small as one step of fine-tuning this way.
        </p>
        <p>
          The guide to <Link href="/guides/model-aliases-and-pinned-versions">model aliases and pinned snapshots</Link>{' '}
          names the field each API uses for the model id, and lists what every model {site.name} tracks reported serving on
          its latest run.
        </p>

        <h2 id="what-a-monitor-cannot-see">What can a monitor of the API not see?</h2>
        <p>
          It cannot see chat apps, your own prompts, or small changes quickly. Apps add system prompts, memory and routing
          on top of the model, and{' '}
          <Link href="/guides/did-chatgpt-get-dumber#confirmed-incidents">several confirmed incidents</Link> happened in that
          layer. Public test questions measure general behaviour, not your workload. A small drop takes days of data to
          separate from noise.
        </p>
        <p>
          Anthropic&rsquo;s <Src id="anthropicApr2026">account of the Claude Code reports in April 2026</Src> traces them
          to changes in Claude Code, the Claude Agent SDK and Claude Cowork, and states:{' '}
          <Src id="anthropicApr2026">&ldquo;The API was not impacted.&rdquo;</Src> Faults can also be partial: its{' '}
          <Src id="anthropicSep2025">postmortem of September 2025</Src> describes three infrastructure bugs that{' '}
          <Src id="anthropicSep2025">&ldquo;intermittently degraded Claude&rsquo;s response quality&rdquo;</Src>, and at
          the worst hour 16% of Sonnet 4 requests were affected.
        </p>
        <p>
          If your product depends on particular prompts, a <Link href="/private-monitors">private monitor</Link> runs those
          on your own API key with the same detector. The <Link href="/glossary">glossary</Link> defines the terms used
          here.
        </p>

        <h2 id="sources">Sources</h2>
        <References
          ids={[
            'anthropicModelIds',
            'gao2025',
            'chen2023',
            'thinkingMachines',
            'atil2025',
            'kubler2026',
            'miller2024',
            'page1954',
            'chauvin2026',
            'anthropicApr2026',
            'anthropicSep2025',
          ]}
        />
      </ReadPage>
    </>
  );
}
