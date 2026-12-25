import type { Metadata } from 'next';
import { Suspense } from 'react';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { articleLd, breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { Rich } from '@/components/read/Rich';
import { References } from '@/components/read/Sources';
import { coverageSentence, publicCoverage } from '@/content/coverage';
import { PAGE_DATES } from '@/content/dates';
import { fmt, publicDetection as d, suiteNumbers as s, times } from '@/content/numbers';
import { loadSiteSummary } from '../_lib/data';
import { AuditSection } from './_sections/Audit';
import { DetectorSection, ScoringSection } from './_sections/Detector';
import { LimitsSection, NoChangeSection } from './_sections/Rest';
import { SuiteSection } from './_sections/Suite';
import { ThresholdsSection } from './_sections/Thresholds';

const TITLE = 'Methodology';
const DESCRIPTION = `How ${site.name} tests AI model APIs every day, grades the answers, and decides when a change is bigger than normal run-to-run variation: the suite, the statistics, the thresholds, the audit and the limits.`;
const dates = PAGE_DATES.methodology;

export const metadata: Metadata = {
  title: 'Methodology: how a model change is told apart from noise',
  description: DESCRIPTION,
  alternates: { canonical: '/methodology' },
  openGraph: { type: 'article', title: `${site.name} methodology`, description: DESCRIPTION, url: '/methodology' },
};

const TOC: TocEntry[] = [
  { id: 'in-short', label: 'In short' },
  { id: 'what-is-sent', label: 'What is sent', children: [{ id: 'examples', label: 'Example questions' }, { id: 'request-settings', label: 'Request settings' }] },
  { id: 'grading', label: 'How answers are graded', children: [{ id: 'refusals', label: 'The refusal detector' }] },
  { id: 'errors', label: 'Errors are not failures' },
  { id: 'metrics', label: 'The metrics' },
  { id: 'daily-score', label: 'A day’s score' },
  {
    id: 'detector',
    label: 'The change detector',
    children: [
      { id: 'baseline', label: 'Baseline and regimes' },
      { id: 'day-test', label: 'One day against its baseline' },
      { id: 'overdispersion', label: 'Day-to-day variation' },
      { id: 'cusum', label: 'The CUSUM' },
      { id: 'anomalies', label: 'Anomalies and shifts' },
      { id: 'onset', label: 'Onset' },
      { id: 'after-a-flag', label: 'After a flag' },
      { id: 'speed-and-length', label: 'Speed and length' },
    ],
  },
  { id: 'thresholds', label: 'How thresholds are set' },
  { id: 'audit', label: 'The audit' },
  { id: 'no-change', label: '“No change detected”' },
  { id: 'harness-versions', label: 'Harness versions' },
  { id: 'aliases', label: 'Alias re-points' },
  { id: 'monitors', label: 'Private monitors' },
  { id: 'limits', label: 'Limits' },
  { id: 'related-work', label: 'Related work' },
  { id: 'references', label: 'References' },
];

/** Whether real results exist yet, and since when: read from the cached site summary the home page uses. */
async function Coverage() {
  const summary = await loadSiteSummary();
  return <Rich text={coverageSentence(publicCoverage(summary))} />;
}

export default function MethodologyPage() {
  return (
    <>
      <JsonLd
        data={articleLd({
          headline: `${site.name} methodology: how a model change is told apart from noise`,
          description: DESCRIPTION,
          path: '/methodology',
          published: dates.published,
          modified: dates.updated,
        })}
      />
      <JsonLd data={breadcrumbLd([], { label: TITLE, path: '/methodology' })} />
      <ReadPage
        title={TITLE}
        lede="How the questions are sent and graded, and how the detector decides that a model changed rather than wobbled."
        meta={
          <>
            <span>Last updated {formatDay(dates.updated)}</span>
            <span>Suite version {s.version}</span>
          </>
        }
        toc={TOC}
      >
        <h2 id="in-short">In short</h2>
        <p>
          Every day, each tracked model API gets the same {s.items} questions, {times(s.reps)} each. Fixed rules in code
          grade every answer. A day&rsquo;s results are compared, question by question, with the model&rsquo;s own recent days,
          allowing for how much its results normally wobble. Evidence of a difference is added up day by day, and a model
          is flagged only when that evidence passes a threshold set so all tracked models together expect about{' '}
          {d.falseAlarmsPerYear} false sustained-change flag a year. Every flag carries its sample sizes, the size of the
          change and a 95% interval.
        </p>
        <p>
          The numbers on this page are read from the code that runs the monitor, so they cannot drift apart from it.
          {site.repoUrl ? (
            <>
              {' '}
              The <a href={site.repoUrl}>source code</a> is public.
            </>
          ) : null}{' '}
          <Suspense fallback={null}>
            <Coverage />
          </Suspense>{' '}
          The audit figures below come from simulations of the detector, with a target of {fmt(d.arl0Target)} days
          between false alarms per stream.
        </p>

        <SuiteSection />
        <ScoringSection />
        <DetectorSection />
        <ThresholdsSection />
        <AuditSection />
        <NoChangeSection />
        <LimitsSection />

        <h2 id="references">References</h2>
        <h3>Statistical methods</h3>
        <References
          ids={['wilson1927', 'hoeffding1956', 'newcombe1998', 'mcnemar1947', 'cochran1954', 'mantel1959', 'mehta1985', 'mccullagh1989', 'page1954', 'siegmund1985', 'hinkley1970', 'hawkins1987', 'huber1981']}
        />
        <h3>Run-to-run variation and sampling settings</h3>
        <References ids={['anthropicGlossary', 'anthropicMigration', 'geminiText', 'vertexParams', 'thinkingMachines']} />
        <h3>Related work</h3>
        <References ids={['chen2023', 'kubler2026', 'miller2024', 'gao2025', 'dima2025', 'zhu2025', 'cai2025']} />
      </ReadPage>
    </>
  );
}
