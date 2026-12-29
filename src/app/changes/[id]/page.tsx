import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChangeLog } from '@/components/changes/ChangeLog';
import { CopyLink } from '@/components/changes/CopyLink';
import { changeTitle, describeChange, isBehaviourChange, KIND_LABELS, labelledChangeTitle } from '@/components/changes/describe';
import { MoversTable } from '@/components/changes/MoversTable';
import { otherChangesOnChart, OtherChangesNote } from '@/components/changes/OtherChanges';
import { TimeSeriesChart } from '@/components/charts/TimeSeriesChart';
import { formatChangeSize, formatCount, formatDay, formatInterval, formatMetric, formatNumber, formatPValue, metricLabel, toMetricKey } from '@/components/format';
import { changePageDescription, changePageTitle } from '@/components/models/reading';
import { PageHeader } from '@/components/PageHeader';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { Callout } from '@/components/Callout';
import { SimulatedTag } from '@/components/SimulatedTag';
import { Stat, StatGroup } from '@/components/Stat';
import { StateBadge } from '@/components/StateBadge';
import { site } from '@/config/site';
import { CORE_SUITE } from '@/core/suite';
import type { ChangeDetail } from '@/db/read-models';
import { publicThresholds } from '@/server/pipeline/thresholds';
import { loadChange, loadChanges } from '../../_lib/data';
import layout from '../../_lib/detail-page.module.css';
import { pageMetadata } from '../../_lib/seo';
import styles from './page.module.css';

const ITEMS = new Map(CORE_SUITE.items.map((item) => [item.id, item]));

/**
 * Same as the model page: the whole page depends on the change in the URL, and an unknown id must answer
 * with a real 404, which `notFound()` can only set before streaming starts. So `params` is read at the top
 * of the page, and this segment is opted out of the instant-navigation check that flags such a read
 * (node_modules/next/dist/docs/messages/instant-shell-url-data.md). Rendering is unchanged.
 */
export const instant = false;

export async function generateStaticParams() {
  const ids = (await loadChanges()).map((c) => ({ id: c.id }));
  // Cache Components needs at least one param to validate the route at build time; it renders notFound().
  return ids.length > 0 ? ids : [{ id: '_' }];
}

async function load(params: PageProps<'/changes/[id]'>['params']): Promise<ChangeDetail> {
  const { id } = await params;
  const change = await loadChange(id);
  if (!change) notFound();
  return change;
}

export async function generateMetadata({ params }: PageProps<'/changes/[id]'>): Promise<Metadata> {
  const c = await load(params);
  return pageMetadata({
    title: changePageTitle(c),
    absolute: true,
    description: changePageDescription(c),
    path: `/changes/${c.id}`,
    type: 'article',
  });
}

export default async function ChangePage({ params }: PageProps<'/changes/[id]'>) {
  const c = await load(params);
  const metric = toMetricKey(c.metric);
  const isAlias = c.kind === 'alias';
  const shift = c.partOfShift ? await loadChange(c.partOfShift) : null;
  const modelChanges = await loadChanges({ modelId: c.modelId });
  const parts = c.kind === 'shift' ? modelChanges.filter((p) => p.partOfShift === c.id) : [];
  // The chart marks this change (an anomaly: the shift it became part of), then any other that falls on it.
  const marked = c.kind === 'anomaly' ? (shift ? [shift] : []) : [c];
  const others = otherChangesOnChart(modelChanges, c, c.series, marked);
  const t = publicThresholds();
  const movers = (c.evidence.movers ?? []).map((m) => ({
    ...m,
    category: ITEMS.get(m.itemId)?.category ?? null,
    prompt: ITEMS.get(m.itemId)?.prompt ?? null,
  }));
  const size = formatChangeSize(metric, c);
  const permalink = `${site.url}/changes/${c.id}`;

  return (
    <div className="page">
      <JsonLd data={breadcrumbLd([{ href: '/changes', label: 'Changes' }], { label: labelledChangeTitle(c), path: `/changes/${c.id}` })} />

      <PageHeader
        breadcrumbs={[{ href: '/changes', label: 'Changes' }]}
        title={changeTitle(c)}
        meta={
          <>
            <Link href={`/models/${c.modelId}`}>{c.modelName}</Link>
            <span>{c.vendor}</span>
            <span>{isAlias ? 'Served model' : metricLabel(c.metric)}</span>
            <span>Detected {formatDay(c.detectedDay)}</span>
            {c.simulated ? <SimulatedTag /> : null}
          </>
        }
        signal={<StateBadge kind={c.kind} />}
      />

      <Callout variant={c.kind === 'anomaly' ? 'caution' : 'changed'} word={KIND_LABELS[c.kind]} title="What was found" as="section">
        <p>{describeChange(c, c.evidence)}</p>
        {shift ? (
          <p>
            This day turned out to be the start of a sustained shift:{' '}
            <Link href={`/changes/${shift.id}`}>{changeTitle(shift)}, flagged {formatDay(shift.detectedDay)}</Link>.
          </p>
        ) : null}
        {c.kind === 'shift' && !isBehaviourChange(c) ? (
          <p>
            This is a speed change. It is flagged and listed, but it does not count as a change in the model&rsquo;s
            behaviour and does not restart its &ldquo;days since change&rdquo; number.
          </p>
        ) : null}
        {c.simulated ? <p>This model is simulated by a test provider. Its numbers are not measurements of a real model.</p> : null}
      </Callout>

      <section className="section" aria-labelledby="numbers-title">
        <h2 id="numbers-title" className="section-title">
          The numbers
        </h2>
        <div className={styles.numbers}>
          <StatGroup label="Size of the change">
            {isAlias ? (
              <>
                <Stat label="Served before" value={<code className={styles.id}>{c.evidence.servedBefore ?? '–'}</code>} />
                <Stat label="Served after" value={<code className={styles.id}>{c.evidence.servedAfter ?? '–'}</code>} />
              </>
            ) : (
              <>
                <Stat label={c.kind === 'anomaly' ? 'Normal level' : 'Before'} value={formatMetric(metric, c.before)} />
                <Stat label={c.kind === 'anomaly' ? 'On the day' : 'After'} value={formatMetric(metric, c.after)} />
                <Stat
                  label="Difference"
                  value={size.estimate}
                  interval={formatInterval(metric, c.ciLow, c.ciHigh, { asDelta: true })}
                  note={size.relative ? `${size.relative} relative` : undefined}
                />
                <Stat label="p-value" value={formatPValue(c.pValue)} note={c.z != null ? `z = ${formatNumber(c.z, 2)}` : undefined} />
              </>
            )}
          </StatGroup>
          <StatGroup label="Samples and dates">
            <Stat label="Samples before" value={formatCount(c.nBefore)} />
            <Stat label={c.kind === 'anomaly' ? 'Samples that day' : 'Samples after'} value={formatCount(c.nAfter)} />
            <Stat label="Onset" value={formatDay(c.onsetDay)} note={c.kind === 'shift' ? 'best estimate of when it began' : undefined} />
            <Stat label="Detected" value={formatDay(c.detectedDay)} />
          </StatGroup>
        </div>
      </section>

      {c.series.length > 0 ? (
        <section className="section" aria-labelledby="chart-title">
          <h2 id="chart-title" className="section-title">
            Around the change
          </h2>
          <OtherChangesNote change={c} others={others} lastDay={c.series.at(-1)?.day} />
          <TimeSeriesChart
            metric={metric}
            points={c.series}
            title={`${c.modelName}: ${metricLabel(c.metric).toLowerCase()} by day`}
            changes={[...marked, ...others]}
            simulated={c.simulated}
            height={280}
          />
        </section>
      ) : null}

      {movers.length > 0 ? (
        <section className="section" aria-labelledby="movers-title">
          <h2 id="movers-title" className="section-title">
            Questions that moved most
          </h2>
          <p className="section-intro">
            Valid answers to each question before and after the onset. One question moving alone is noise; many moving the
            same way is the change. Open a question to read its exact text.
          </p>
          <MoversTable movers={movers} rateLabel={metric === 'refusal' ? 'Refusal rate' : 'Pass rate'} />
        </section>
      ) : null}

      {parts.length > 0 ? (
        <section className="section" aria-labelledby="parts-title">
          <h2 id="parts-title" className="section-title">
            How it began
          </h2>
          <p className="section-intro">One-day anomalies flagged before the shift was confirmed.</p>
          <ChangeLog changes={parts} label="One-day anomalies that became part of this shift" hideModel />
        </section>
      ) : null}

      <Callout variant="notice" title="How to read this" as="section" className="section">
        <ul>
          <li>
            <strong>{KIND_LABELS.shift}:</strong> results stayed away from the model&rsquo;s normal level for longer
            than chance allows. The interval is the 95% range for the size of the change.
          </li>
          <li>
            <strong>{KIND_LABELS.anomaly}:</strong> a single day more than {formatNumber(t.anomalyZ, 1)} standard errors from
            normal. It may be a provider incident rather than a change in the model.
          </li>
          <li>
            <strong>{KIND_LABELS.alias}:</strong> the provider started reporting a different underlying model for the
            same alias.
          </li>
          <li>
            Thresholds are set from a false-alarm budget: across {t.streamBudget} monitored series (models × metrics), about{' '}
            {t.falseAlarmsPerYear === 1 ? 'one false sustained-change flag' : `${t.falseAlarmsPerYear} false sustained-change flags`}{' '}
            and about {t.falseAlarmsPerYear === 1 ? 'one false one-day anomaly' : `${t.falseAlarmsPerYear} false one-day anomalies`} are
            expected per year. A single flag is strong evidence, not proof.
          </li>
          <li>This measures the model&rsquo;s API, not any chat app built on it.</li>
        </ul>
        <p className={layout.links}>
          <Link href={`/models/${c.modelId}`} className="link-standalone">
            {c.modelName}: all readings
          </Link>
          <Link href="/methodology" className="link-standalone">
            The full method
          </Link>
          <Link href="/changes" className="link-standalone">
            Every flagged change
          </Link>
        </p>
      </Callout>

      <div className="section">
        <CopyLink url={permalink} />
      </div>
    </div>
  );
}
