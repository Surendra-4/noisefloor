import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';
import { Badge } from '@/components/Badge';
import { CalibrationProgress } from '@/components/CalibrationProgress';
import { ChangeLog } from '@/components/changes/ChangeLog';
import { RecordKey, RecordLine, RecordLineExplorer, RecordScale } from '@/components/charts/RecordLine';
import { TimeSeriesChart } from '@/components/charts/TimeSeriesChart';
import { EmptyState } from '@/components/EmptyState';
import { formatCount, formatDay, formatDays, formatPlural, formatTimes } from '@/components/format';
import { HeaderCounter } from '@/components/HeaderCounter';
import { modelAnswer, retiredAnswer } from '@/components/models/answer';
import { CategoryMultiples } from '@/components/models/CategoryMultiples';
import { itemRowId, ItemsTable } from '@/components/models/ItemsTable';
import { presentMarks, servedBy } from '@/components/models/ModelsTable';
import { isPublishable, modelDescription, readingSentence, relatedModels } from '@/components/models/reading';
import { changedOn, errorsOnlyLabel, hasReading, RECORD_CATEGORIES, recordLabel } from '@/components/models/record';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelBody, PanelFoot } from '@/components/Panel';
import { breadcrumbLd, JsonLd, organization } from '@/components/read/JsonLd';
import { Callout } from '@/components/Callout';
import { SimulatedTag } from '@/components/SimulatedTag';
import { StateBadge, STATUS_BADGES } from '@/components/StateBadge';
import { METRICS, type MetricInfo, type MetricKey } from '@/config/metrics';
import { TRACKED_MODELS } from '@/config/models';
import { detectConfig, runConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { CORE_SUITE } from '@/core/suite';
import type { MetricPoint, ModelDetail, ModelSummary } from '@/db/read-models';
import { loadChange, loadLatestItemOutcomes, loadModelDetail, loadModels } from '../../../_lib/data';
import layout from '../../../_lib/detail-page.module.css';
import { pageMetadata } from '../../../_lib/seo';
import styles from './page.module.css';

/** Days shown on each chart; the full series is in the API. */
const WINDOW = 90;
const SECONDARY: MetricKey[] = ['refusal', 'ttft', 'tps', 'output_tokens', 'cost', 'error_rate'];
const crumbs = [{ href: '/models', label: 'Models' }];
const PROMPTS = new Map(CORE_SUITE.items.map((item) => [item.id, item.prompt]));

/**
 * Navigations into a model page wait for its render instead of painting a shared App Shell first. The whole
 * page, from the title down, depends on the model in the URL, and an unknown model must answer with a real
 * 404: `notFound()` can only set that status before streaming starts, so `params` is read at the top of the
 * page rather than inside a <Suspense> boundary (which would stream a 200 with a noindex tag). Reading it
 * there trips the instant-navigation check (node_modules/next/dist/docs/messages/instant-shell-url-data.md);
 * this opts the segment out of that check, as the docs allow for a route that needs URL data high in the
 * tree. Rendering is unchanged: known models are still prerendered from generateStaticParams, and every
 * read is cached ('use cache' in ../../../_lib/data.ts).
 */
export const instant = false;

export async function generateStaticParams() {
  const params = (await loadModels()).map((m) => {
    const [provider, ...rest] = m.id.split('/');
    return { provider, model: rest.join('/') };
  });
  // Cache Components needs at least one param to validate the route at build time; it renders notFound().
  return params.length > 0 ? params : [{ provider: '_', model: '_' }];
}

async function load(params: PageProps<'/models/[provider]/[model]'>['params']): Promise<ModelDetail> {
  const { provider, model } = await params;
  const detail = await loadModelDetail(`${provider}/${model}`);
  if (!detail) notFound();
  return detail;
}

export async function generateMetadata({ params }: PageProps<'/models/[provider]/[model]'>): Promise<Metadata> {
  const detail = await load(params);
  const s = detail.summary;
  const publishable = isPublishable(s);
  return pageMetadata({
    title: `${s.name}: daily API quality and speed`,
    absolute: true,
    description: modelDescription(detail),
    path: `/models/${s.id}`,
    // Out of search results until there is a scored reading to show, and once the model is no longer
    // tracked (its page and history stay up).
    robots: s.active && publishable ? undefined : { index: false, follow: true },
    // The Markdown twin exists only for a model with a reading (latest.md answers 404 otherwise).
    types: publishable ? { 'text/markdown': `/models/${s.id}/latest.md` } : undefined,
  });
}

export default async function ModelPage({ params }: PageProps<'/models/[provider]/[model]'>) {
  const detail = await load(params);
  const s = detail.summary;
  const last = s.lastChange;
  const [evidence, records, models] = await Promise.all([
    s.status === 'changed' && last?.kind === 'alias' ? loadChange(last.id).then((c) => c?.evidence) : undefined,
    loadLatestItemOutcomes(),
    loadModels(),
  ]);
  const answer = s.active ? modelAnswer(detail, evidence) : retiredAnswer(detail);
  const recent = (points: MetricPoint[]) => points.slice(-WINDOW);
  const span = (points: MetricPoint[]) =>
    points.length > WINDOW ? `last ${formatDays(WINDOW)}` : `${points.length === 1 ? '' : 'all '}${formatDays(points.length)}`;
  const chartChanges = (key: MetricKey) => detail.changes.filter((c) => c.metric === key && c.kind !== 'anomaly');
  const latestQuality = s.latest.quality;
  const spec = TRACKED_MODELS.find((m) => m.id === s.id);
  const extraFields = spec?.extraBody && Object.keys(spec.extraBody).length > 0 ? JSON.stringify(spec.extraBody) : null;
  const itemWindow = Math.min(30, detail.series.quality.length);
  const host = servedBy(s);
  const related = relatedModels(s, models);
  // The dated reading first (null for a model with none, a simulated one, or one no longer tracked), then who
  // makes it. The reading already says it comes from the daily run of fixed questions, so the sentence about
  // what the model is sent appears only when there is no reading to show.
  const reading = readingSentence(detail, site.name);
  const maker = `Made by ${s.vendor}${host ? `, served by ${host}` : ''}.`;
  const about = !s.active
    ? `${s.simulated ? 'A simulated model.' : maker} No longer tracked${s.lastDay ? `: its last run was on ${formatDay(s.lastDay)}` : ''}. Its page and history stay up.`
    : s.simulated
      ? 'A simulated model. Its readings come from a test provider, not from a real API.'
      : reading
        ? maker
        : `${maker} ${site.name} sends it the same ${formatCount(CORE_SUITE.items.length)} questions through its API every day.`;

  // The latest run, question by question (the record line).
  const record = records.get(s.id) ?? null;
  const recordChanged = changedOn(s, record?.day);
  const recordName = recordLabel(record?.outcomes ?? null, recordChanged);
  // Each failed answer on the line leads to its row in the questions below (when they are shown).
  const itemIds = new Set(detail.items.map((i) => i.itemId));
  const recordFailures = record?.outcomes?.some((o) => o !== null && o > 0) ?? false;
  const recordTargets = recordFailures && itemIds.size > 0;

  // Calibration: valid quality days measured, of the days the detector needs before it can flag.
  const needed = detectConfig.minBaselineRate;
  const measured = Math.min(needed, detail.series.quality.filter((p) => p.state !== 'insufficient').length);

  return (
    <div className="page">
      <JsonLd data={breadcrumbLd(crumbs, { label: s.name, path: `/models/${s.id}` })} />
      {isPublishable(s) ? <JsonLd data={datasetLd(detail)} /> : null}

      <PageHeader
        breadcrumbs={crumbs}
        title={s.name}
        description={`${reading ?? ''} ${about}`.trim()}
        meta={
          <>
            <span>
              API id <code>{s.apiModel}</code>
            </span>
            <span>
              {s.simulated
                ? 'Simulated by a test provider'
                : s.pinned
                  ? 'Pinned snapshot: this id should always mean the same model'
                  : 'Moving alias: the provider can point it at a new model at any time'}
            </span>
            {s.servedModel ? (
              <span>
                Provider reports serving <code>{s.servedModel}</code>
              </span>
            ) : null}
            {s.firstDay ? (
              <span>
                {s.active ? `Tracked since ${formatDay(s.firstDay)}` : `Tracked ${formatDay(s.firstDay)} to ${formatDay(s.lastDay)}`}
              </span>
            ) : null}
            {s.lastDay && s.active ? <span>Last run {formatDay(s.lastDay)}</span> : null}
            {s.simulated ? <SimulatedTag /> : null}
            <RelatedModels {...related} vendor={s.vendor} />
          </>
        }
        signal={
          !s.active ? (
            <Badge size="md" title="Dropped from the daily run. Its page and history stay up.">
              No longer tracked
            </Badge>
          ) : (
            <>
              <StateBadge status={s.status} />
              {s.status === 'calibrating' ? (
                <CalibrationProgress done={measured} total={needed} />
              ) : s.daysSinceChange != null ? (
                <HeaderCounter
                  value={s.daysSinceChange}
                  caption={s.neverChanged ? 'days tracked, no change' : 'days since last change'}
                  label={
                    s.neverChanged
                      ? `${formatDays(s.daysSinceChange)} tracked with no change in behaviour detected.`
                      : `${formatDays(s.daysSinceChange)} since the last detected change in behaviour.`
                  }
                />
              ) : null}
            </>
          )
        }
      />

      {record ? (
        <section className="section" aria-labelledby="record-title">
          <div className={styles.recordHead}>
            <div>
              <h2 id="record-title" className="section-title">
                {s.active ? 'Latest' : 'Last'} run, question by question
              </h2>
              <p className={styles.recordMeta}>
                {record.day ? `${formatDay(record.day)} · ` : ''}
                {formatCount(CORE_SUITE.items.length)} questions in suite order
                {s.simulated ? ' · simulated data' : ''}
              </p>
            </div>
            <RecordKey marks={presentMarks([s], records)} />
          </div>
          <div className={styles.recordPlot}>
            <RecordScale categories={RECORD_CATEGORIES} always />
            {recordTargets ? (
              <RecordLineExplorer
                outcomes={record.outcomes}
                changed={recordChanged}
                label={recordName}
                itemHref={(id) => (itemIds.has(id) ? `#${itemRowId(id)}` : '#items-title')}
              />
            ) : (
              // A run of API errors only is not a reading: the dotted line, named as such.
              <RecordLine
                outcomes={hasReading(record.outcomes) ? record.outcomes : null}
                changed={recordChanged}
                label={recordName}
                pendingLabel={
                  record.outcomes && !hasReading(record.outcomes)
                    ? errorsOnlyLabel(record.day)
                    : !record.outcomes && record.running
                      ? 'First run in progress'
                      : undefined
                }
              />
            )}
          </div>
          {record.outcomes ? (
            <p className={styles.recordSummary}>
              {recordName.endsWith('.') ? recordName : `${recordName}.`}
              {recordTargets ? ' Point at a dip to see which question failed; select it to open the question below.' : null}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* The answer (see detail-page.module.css), on the flush panel parts: a hidden h2, the headline, its
          detail lines and the standalone links in the body; the state badge and its meaning in the foot band. */}
      <div className="section">
        <Panel flush aria-labelledby="answer-title">
          <PanelBody className={layout.answer}>
            <h2 id="answer-title" className="visually-hidden">
              Has it changed?
            </h2>
            <p className={`section-title ${layout.answerHeadline}`}>{answer.headline.replace(/\.$/, '')}</p>
            {answer.detail.map((line) => (
              <p key={line} className={layout.answerDetail}>
                {line}
              </p>
            ))}
            <p className={layout.links}>
              {last ? (
                <Link href={`/changes/${last.id}`} className="link-standalone">
                  Evidence for the last change in behaviour
                </Link>
              ) : null}
              <Link href="/methodology" className="link-standalone">
                How changes are detected
              </Link>
            </p>
          </PanelBody>
          {/* While calibrating, the headline already says no change can be flagged yet; a model no longer
              tracked has no live state to explain. */}
          {s.status === 'calibrating' || !s.active ? null : (
            <PanelFoot
              note={
                <span className={layout.answerMeaning}>
                  <StateBadge status={s.status} size="sm" /> <span>{STATUS_BADGES[s.status].meaning}</span>
                </span>
              }
            />
          )}
        </Panel>
      </div>

      {s.lastDay ? (
        <>
          <section className="section" aria-labelledby="quality-title">
            <h2 id="quality-title" className="section-title">
              Quality
            </h2>
            <TimeSeriesChart
              metric="quality"
              points={recent(detail.series.quality)}
              title={`Quality by day, ${span(detail.series.quality)}`}
              changes={chartChanges('quality')}
              harnessChanges={detail.harnessChanges}
              simulated={s.simulated}
              height={300}
            />
          </section>

          <section className="section" aria-labelledby="metrics-title">
            <h2 id="metrics-title" className="section-title">
              Refusals, speed and cost
            </h2>
            <div className={styles.chartGrid}>
              {SECONDARY.map((key) => (
                <div key={key} className={styles.chartCell}>
                  <TimeSeriesChart
                    metric={key}
                    points={recent(detail.series[key])}
                    title={`${METRICS[key].label}, ${span(detail.series[key])}`}
                    changes={chartChanges(key)}
                    harnessChanges={detail.harnessChanges}
                    simulated={s.simulated}
                    height={180}
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="section" aria-labelledby="categories-title">
            <h2 id="categories-title" className="section-title">
              Quality by category
            </h2>
            <p className="section-intro">
              Daily quality on each part of the suite, {span(detail.series.quality)}. Categories are charted to show where a
              change sits; only the overall score can raise a flag.
              {s.simulated ? ' Simulated data.' : ''}
            </p>
            <CategoryMultiples categories={detail.categories.map((c) => ({ ...c, series: recent(c.series) }))} />
          </section>
        </>
      ) : null}

      <section className="section" aria-labelledby="changes-title">
        <h2 id="changes-title" className="section-title">
          Flagged changes
        </h2>
        {detail.changes.length > 0 ? (
          <>
            <p className="section-intro">
              Every event for this model, newest first. Speed changes are listed but do not reset the days since change.
            </p>
            <ChangeLog changes={detail.changes} label={`Flagged changes for ${s.name}`} hideModel />
          </>
        ) : (
          <EmptyState title={s.active ? 'No flagged changes yet' : 'No flagged changes'}>
            {!s.firstDay
              ? 'Nothing can be flagged before the first readings.'
              : s.active
                ? `Tracking began ${formatDay(s.firstDay)}. When the detector flags a change for this model, it is listed here with its evidence.`
                : `Nothing was flagged while it was tracked, from ${formatDay(s.firstDay)} to ${formatDay(s.lastDay)}.`}
          </EmptyState>
        )}
      </section>

      {detail.items.length > 0 ? (
        <section className="section" aria-labelledby="items-title">
          <h2 id="items-title" className="section-title">
            Questions
          </h2>
          <p className="section-intro">
            Each question&rsquo;s valid answers over the last {formatDays(itemWindow)}. Open a question to read its exact text.
            {s.simulated ? ' Simulated data.' : ''}
          </p>
          <ItemsTable items={detail.items.map((i) => ({ ...i, prompt: PROMPTS.get(i.itemId) ?? null }))} windowDays={itemWindow} />
        </section>
      ) : null}

      <Callout variant="notice" title="How this is measured" as="section" className="section">
        <ul>
          <li>
            {s.active ? 'Every day, ' : 'Each day while it was tracked, '}
            {formatCount(CORE_SUITE.items.length)} questions {s.active ? 'are' : 'were'} sent to this model&rsquo;s API{' '}
            {formatTimes(runConfig.repsPerItem)} each:{' '}
            {formatPlural(CORE_SUITE.items.length * runConfig.repsPerItem, 'request')}.
            {latestQuality ? ` The ${s.active ? 'latest' : 'last'} quality score rests on ${formatPlural(latestQuality.n, 'valid answer')}.` : ''}
          </li>
          {extraFields ? (
            <li>
              This model&rsquo;s reasoning step is switched off, or set to its lowest level where it cannot be switched
              off: left on, it used up the answer length limit and answers came back empty. Each request adds{' '}
              <code>{extraFields}</code>.
            </li>
          ) : null}
          <li>A failed API call is counted as an API error, never as a failed answer.</li>
          <li>
            Results are compared only within one <Link href="/methodology#harness-versions">harness version</Link>:
            the test suite plus the answer length limit and any extra request fields this model is sent
            {detail.suiteVersion ? (
              <>
                {' '}
                (now <code>{detail.suiteVersion}</code>)
              </>
            ) : null}
            {detail.harnessChanges.length > 0
              ? `. The harness last changed on ${formatDay(detail.harnessChanges.at(-1))}.`
              : '.'}
          </li>
          <li>
            This measures the model&rsquo;s API. Changes inside chat apps, such as a new system prompt or routing, are
            outside what it can see.
          </li>
        </ul>
        <p>
          <Link href="/methodology">Read the full method</Link> or get this model&rsquo;s data as JSON from{' '}
          <a href={`/api/v1/models/${s.id}`}>
            <code>/api/v1/models/{s.id}</code>
          </a>
          .
        </p>
      </Callout>
    </div>
  );
}

/**
 * The related-models line, as the last item of the header's meta row (one item, so it starts its own line
 * rather than trailing the facts before it): the same model served by another host, then the rest of its
 * maker's tracked models. Nothing when there are none.
 */
function RelatedModels({ sameModel, sameVendor, vendor }: { sameModel: ModelSummary[]; sameVendor: ModelSummary[]; vendor: string }) {
  if (sameModel.length === 0 && sameVendor.length === 0) return null;
  return (
    <span>
      {sameModel.length > 0 ? (
        <>
          The same model on {sameModel.length === 1 ? 'another host' : 'other hosts'}: <ModelLinks models={sameModel} />
        </>
      ) : null}
      {sameModel.length > 0 && sameVendor.length > 0 ? ' · ' : null}
      {sameVendor.length > 0 ? (
        <>
          Also from {vendor}: <ModelLinks models={sameVendor} />
        </>
      ) : null}
    </span>
  );
}

/** Model names as links, in a sentence: "A, B and C". */
function ModelLinks({ models }: { models: ModelSummary[] }) {
  return models.map((m, i) => (
    <Fragment key={m.id}>
      {i === 0 ? null : i === models.length - 1 ? ' and ' : ', '}
      <Link href={`/models/${m.id}`}>{m.name}</Link>
    </Fragment>
  ));
}

/** schema.org unit text for each metric unit. */
const UNIT_TEXT: Record<MetricInfo['unit'], string> = {
  share: 'fraction, 0 to 1',
  ms: 'milliseconds',
  tokens_per_s: 'tokens per second',
  tokens: 'tokens',
  usd_per_1k: 'US dollars per 1,000 answers',
};

/**
 * Dataset markup for a model with a scored reading: this page is the canonical page of one daily table,
 * with a JSON download. Optional values appear only when they exist (no licence is set yet).
 */
function datasetLd(detail: ModelDetail) {
  const s = detail.summary;
  const url = `${site.url}/models/${s.id}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': `${url}#dataset`,
    name: `${s.name} daily API measurements`,
    description: `Daily pass rate on fixed questions graded by rules in code, refusal rate, time to first token, output speed, output length, list-price cost and API error rate for ${s.name} (${s.vendor}), measured once a day by ${site.name}. Each daily value carries its sample size and, for rates, a 95% interval.`,
    url,
    keywords: [s.name, s.vendor, 'LLM evaluation', 'model drift', 'time to first token', 'refusal rate'],
    creator: { '@type': 'Organization', '@id': organization['@id'], name: site.name, url: site.url },
    isAccessibleForFree: true,
    ...(site.dataLicenceUrl ? { license: site.dataLicenceUrl } : {}),
    ...(s.firstDay && s.lastDay ? { temporalCoverage: `${s.firstDay}/${s.lastDay}` } : {}),
    ...(s.lastDay ? { dateModified: s.lastDay } : {}),
    ...(detail.suiteVersion ? { version: detail.suiteVersion } : {}),
    measurementTechnique: `${site.url}/methodology`,
    variableMeasured: Object.values(METRICS).map((m) => ({
      '@type': 'PropertyValue',
      name: m.label,
      description: m.description,
      unitText: UNIT_TEXT[m.unit],
    })),
    includedInDataCatalog: { '@type': 'DataCatalog', name: `${site.name} daily AI model API measurements`, url: `${site.url}/models` },
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${site.url}/api/v1/models/${s.id}` }],
  };
}
