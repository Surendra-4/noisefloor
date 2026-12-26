import type { Metadata } from 'next';
import { ChangesRecord } from '@/components/changes/ChangesRecord';
import { formatDay } from '@/components/format';
import { FeedIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { StateBadge } from '@/components/StateBadge';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { publicCoverage } from '@/content/coverage';
import type { ChangeKind } from '@/db/read-models';
import { loadChanges, loadModels, loadSiteSummary } from '../_lib/data';
import { pageMetadata } from '../_lib/seo';
import { PAGE } from './meta';
import styles from './page.module.css';

const KINDS: ChangeKind[] = ['shift', 'anomaly', 'alias'];

export async function generateMetadata(): Promise<Metadata> {
  const changes = await loadChanges();
  const latest = changes[0];
  const since = latest ? null : publicCoverage(await loadSiteSummary()).since;
  const description = latest
    ? `Every change ${site.name} has flagged in an AI model API, newest first: ${changes.length} so far, the latest on ${formatDay(latest.detectedDay)}. Each with its size, 95% interval and evidence.`
    : since
      ? `Every change ${site.name} flags in an AI model API, with its size, 95% interval and evidence. Nothing has been flagged since tracking began on ${formatDay(since)}.`
      : `Every change ${site.name} flags in an AI model API is listed here with its size, 95% interval and evidence. Nothing has been flagged yet.`;
  return pageMetadata({ title: PAGE.title, description, path: '/changes' });
}

/*
 * The kind and model filters come from the URL (plain links and a GET form), and the record they ask for
 * must be in the HTML itself: a record behind <Suspense> streams into a hidden node that only React's
 * inline script swaps in, so without JavaScript the fallback would stay, and with it the fallback would
 * show the unfiltered record until the swap. So `searchParams` is read at the top of the page, with no
 * fallback in front of the record, and `instant = false` opts the route out of the instant-navigation
 * check that this trips (node_modules/next/dist/docs/messages/instant-shell-url-data.md, "Allow blocking
 * route", "Opt the page out"). Each request renders the page; every read is cached ('use cache' in
 * ../_lib/data.ts).
 */
export const instant = false;

export default async function ChangesPage({ searchParams }: PageProps<'/changes'>) {
  const [changes, models, q] = await Promise.all([loadChanges(), loadModels(), searchParams]);
  const kind = typeof q.kind === 'string' && KINDS.includes(q.kind as ChangeKind) ? (q.kind as ChangeKind) : null;
  const modelId = typeof q.model === 'string' && models.some((m) => m.id === q.model) ? q.model : null;

  return (
    <div className="page">
      <JsonLd data={breadcrumbLd([], { label: 'Changes', path: '/changes' })} />
      <PageHeader
        title={PAGE.h1}
        description={PAGE.lede}
        actions={
          <a href="/changes.xml" className="link-standalone">
            <FeedIcon size={16} />
            Subscribe to the change feed
          </a>
        }
      />

      <ChangesRecord changes={changes} models={models} filter={{ kind, modelId }} falseAlarmsPerYear={detectConfig.falseAlarmsPerYear} />

      <section className="section" aria-labelledby="kinds-title">
        <h2 id="kinds-title" className="section-title">
          Three kinds of change
        </h2>
        <dl className={styles.kindList}>
          <div>
            <dt>
              <StateBadge kind="shift" size="sm" />
            </dt>
            <dd>
              Results stayed away from the model&rsquo;s normal level for longer than chance allows. Shifts in quality,
              refusals or output length count as a change in behaviour. Speed shifts are listed too, but a slower server is
              not a different model.
            </dd>
          </div>
          <div>
            <dt>
              <StateBadge kind="anomaly" size="sm" />
            </dt>
            <dd>
              A single day far outside normal variation. Often a provider incident. If it persists, it is folded into the
              shift it became part of.
            </dd>
          </div>
          <div>
            <dt>
              <StateBadge kind="alias" size="sm" />
            </dt>
            <dd>
              A moving alias, such as a &ldquo;latest&rdquo; name, started serving a different underlying model, going by
              the model id the provider reports with each answer.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
