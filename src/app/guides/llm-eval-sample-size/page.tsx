import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDay, formatInterval, formatMetric, formatPlural, formatTimes } from '@/components/format';
import { articleLd, breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { References, Src } from '@/components/read/Sources';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import type { MetricPoint } from '@/db/read-models';
import { PAGE_DATES } from '@/content/dates';
import { fmt, publicDetection as d, suiteNumbers as s } from '@/content/numbers';
import { DETECT_Z, ERROR_BAR_EXAMPLES, ERROR_BARS, EXAMPLES, P, pts } from '@/content/sample-size';
import { loadModelDetail, loadSiteSummary } from '@/app/_lib/data';
import { pageMetadata } from '@/app/_lib/seo';
import { trackedIds } from '../model-aliases-and-pinned-versions/model-ids';
import { GUIDE } from './meta';
import { SampleSizeTable } from './SampleSizeTable';
import { lastTwoScoredDays } from './two-days';

const dates = PAGE_DATES.guideSampleSize;
const crumbs = [{ href: '/guides', label: 'Guides' }];

export const metadata: Metadata = pageMetadata({
  title: GUIDE.title,
  absolute: true,
  description: GUIDE.description,
  path: GUIDE.path,
  type: 'article',
});

const TOC: TocEntry[] = [
  { id: 'why-scores-change', label: 'Why scores change from run to run' },
  { id: 'error-bar', label: 'The error bar on a pass rate' },
  { id: 'answers-to-see-a-drop', label: 'Answers needed to see a drop' },
  { id: 'repeating-prompts', label: 'Does repeating prompts help?' },
  { id: 'real-variation', label: 'Real day-to-day variation' },
  { id: 'avoiding-false-alarms', label: 'Avoiding false alarms' },
  { id: 'sources', label: 'Sources' },
];

/** A scored day's pass rate with its 95% interval, formatted as on the model pages; a dash for no day. */
function passRate(p: MetricPoint | null) {
  if (!p) return '–';
  const interval = formatInterval('quality', p.ciLow, p.ciHigh);
  return interval === '–' ? formatMetric('quality', p.value) : `${formatMetric('quality', p.value)} (${interval})`;
}

export default async function SampleSizeGuidePage() {
  // Cached reads ('use cache' in app/_lib/data.ts): the site summary, then each tracked model's series, as the
  // model pages read them.
  const summary = await loadSiteSummary();
  const tracked = trackedIds(summary.models);
  const rows = await Promise.all(
    tracked.map(async (m) => {
      const detail = await loadModelDetail(m.id);
      return { model: m, ...lastTwoScoredDays(detail?.series.quality ?? []) };
    }),
  );
  const { small, large } = ERROR_BAR_EXAMPLES;
  const [first, second, third] = EXAMPLES;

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
        <h2 id="why-scores-change">Why do eval scores change from run to run?</h2>
        <p>
          Scores move because a model does not give the same answer twice, and because any test is a sample of questions.
          Providers say so: Anthropic&rsquo;s documentation states that even at temperature 0{' '}
          <Src id="anthropicGlossary">&ldquo;the results will not be fully deterministic&rdquo;</Src>. Two runs of one eval
          on one unchanged model will differ by some amount every time.
        </p>
        <p>
          The amount can be large. Testing settings meant to be deterministic, Atil and colleagues report{' '}
          <Src id="atil2025">&ldquo;accuracy variations up to 15% across naturally occurring runs&rdquo;</Src>. The{' '}
          <Link href="/glossary#run-to-run-variation">glossary</Link> calls this run-to-run variation. A change in a score
          means something only when it is larger.
        </p>

        <h2 id="error-bar">How wide is the error bar on a pass rate?</h2>
        <p>
          For a pass rate <var>p</var> measured on <var>n</var> answers, the standard error is the square root of{' '}
          <span data-nowrap>
            <var>p</var> &times; (1 &minus; <var>p</var>) &divide; <var>n</var>
          </span>
          , and the 95% margin is about twice that. At an{' '}
          {fmt(P * 100)}% pass rate, {fmt(small.n)} answers give a margin of about {pts(small.margin)} either way;{' '}
          {fmt(large.n)} answers give about {fmt(large.margin * 100, 1)}.
        </p>
        <ProseTable caption={`The error bar on one pass rate of ${fmt(P * 100)}%`}>
          <thead>
            <tr>
              <th scope="col">Answers</th>
              <th scope="col" data-num>
                Standard error
              </th>
              <th scope="col" data-num>
                95% margin, either way
              </th>
            </tr>
          </thead>
          <tbody>
            {ERROR_BARS.map((r) => (
              <tr key={r.n}>
                <th scope="row">{fmt(r.n)}</th>
                <td data-num>{pts(r.se)}</td>
                <td data-num>&plusmn;{pts(r.margin)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          <Src id="miller2024">Miller</Src> sets out these formulas for evals, with the versions for comparing two models
          on the same questions and for planning how many questions an eval needs.
        </p>

        <h2 id="answers-to-see-a-drop">How many answers does it take to see a drop?</h2>
        <p>
          To see a drop four times in five, it must be about {fmt(DETECT_Z, 1)} standard errors of the difference between
          the two runs. At an {fmt(P * 100)}% pass rate that means about {pts(first.detectable, 0)} with {fmt(first.n)}{' '}
          answers a side, {pts(second.detectable, 0)} with {fmt(second.n)}, and {pts(third.detectable, 0)} with{' '}
          {fmt(third.n)}. Halving the detectable drop takes four times the answers.
        </p>
        <SampleSizeTable />
        <p>
          The same table appears in the guide to{' '}
          <Link href="/guides/did-chatgpt-get-dumber#worked-example">telling whether a model got worse</Link>, which works
          through its first row by hand.
        </p>

        <h2 id="repeating-prompts">Does repeating each prompt help?</h2>
        <p>
          Yes. Asking each question several times averages away the model&rsquo;s own run-to-run variation, which{' '}
          <Src id="wang2025">one large 2025 analysis</Src> found is usually the bigger of the two noise sources when two
          models are compared on the same questions.{' '}
          <Src id="kubler2026">Comparing question by question, not total against total</Src>, also narrows the error bar.
        </p>
        <p>
          In the analysis&rsquo;s own words,{' '}
          <Src id="wang2025">&ldquo;paired prediction noise typically exceeds paired data noise&rdquo;</Src>.{' '}
          {s.reps === 1
            ? `${site.name}’s public run asks each of its ${s.items} questions once a day, which is what the free API limits of the tracked models allow, so its detector relies on comparing each day with the days before it.`
            : `${site.name}’s public run asks each of its ${s.items} questions ${formatTimes(s.reps)} a day.`}
        </p>

        <h2 id="real-variation">What does real day-to-day variation look like?</h2>
        <p>
          The table shows it for each model {site.name} tracks: its pass rate on the two most recent days with valid
          answers, with 95% intervals. The questions, checks and settings were identical on both days, so the gap between
          the two columns is run-to-run variation unless the model was changed between them.
        </p>
        <ProseTable caption="Pass rate on each tracked model’s two most recent scored days, with 95% intervals">
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Earlier day</th>
              <th scope="col" data-num>
                Pass rate, earlier day
              </th>
              <th scope="col">Latest day</th>
              <th scope="col" data-num>
                Pass rate, latest day
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ model, earlier, later }) => (
              <tr key={model.id}>
                <th scope="row">
                  <Link href={`/models/${model.id}`}>{model.name}</Link>
                </th>
                <td data-nowrap>{earlier ? formatDay(earlier.day) : '–'}</td>
                <td data-num>{passRate(earlier)}</td>
                <td data-nowrap>{later ? formatDay(later.day) : '–'}</td>
                <td data-num>{passRate(later)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          A dash means the model does not have two scored days yet. A day with too few valid answers is not scored, and an
          API error never counts as a failed answer, so a model whose calls failed shows a dash rather than 0%. Each
          model&rsquo;s page charts every day.
        </p>

        <h2 id="avoiding-false-alarms">How does a monitor avoid false alarms?</h2>
        <p>
          By learning the normal range first and setting the alarm threshold from a budget of false alarms. A single day
          outside the range is not enough; evidence has to build up over several days. The price is delay: a small change
          takes days or weeks of data to flag.
        </p>
        <p>
          {site.name}&rsquo;s public detector needs {detectConfig.minBaselineRate} valid days for a model before it can
          flag a change, and sets its threshold so that all tracked models together expect about{' '}
          {formatPlural(d.falseAlarmsPerYear, 'false sustained-change flag')} a year. The{' '}
          <Link href="/methodology#thresholds">methodology</Link> shows how the threshold is set, the{' '}
          <Link href="/glossary#false-alarm">glossary</Link> defines a false-alarm budget, and the guide to{' '}
          <Link href="/guides/detect-silent-model-updates">detecting a silent model update</Link> puts the steps in order.
        </p>

        <h2 id="sources">Sources</h2>
        <References ids={['anthropicGlossary', 'atil2025', 'miller2024', 'wang2025', 'kubler2026']} />
      </ReadPage>
    </>
  );
}
