import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LinkButton } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { formatDay, formatPlural, formatTimes } from '@/components/format';
import {
  DEFAULT_SORT,
  InactiveModelsTable,
  matchesSearch,
  ModelsTable,
  ModelsTableHead,
  modelsHref,
  parseSort,
  presentMarks,
  searchWords,
  SORT_LABELS,
  sortModels,
  type Sort,
  type SortKey,
} from '@/components/models/ModelsTable';
import { isPublishable } from '@/components/models/reading';
import { PageHeader } from '@/components/PageHeader';
import { JsonLd } from '@/components/read/JsonLd';
import { site } from '@/config/site';
import type { LatestItemOutcomes } from '@/db/queries';
import type { ModelSummary } from '@/db/read-models';
import { loadLatestItemOutcomes, loadSiteSummary } from '../_lib/data';
import { pageMetadata } from '../_lib/seo';
import { ModelsToolbar } from './ModelsToolbar';
import styles from './page.module.css';

/** Sorts offered in the toolbar: what the table shows. The Model and Pass rate heads also sort, both ways. */
const SORT_OPTIONS: SortKey[] = ['name', 'quality', 'days'];

/** A search longer than this is cut before it is matched or echoed. */
const MAX_QUERY = 80;

export async function generateMetadata(): Promise<Metadata> {
  const { models, lastRunDay } = await loadSiteSummary();
  const active = models.filter((m) => m.active);
  const description =
    active.length > 0
      ? `Daily quality, refusals, speed and cost for ${active.length} AI model APIs${lastRunDay ? `, last measured ${formatDay(lastRunDay)}` : ''}. Each with its 95% interval and the days since its last detected change.`
      : `Daily quality, refusals, speed and cost for AI model APIs, each with its 95% interval. First readings appear after the first daily run.`;
  return pageMetadata({ title: 'AI model API quality and speed, tested daily', description, path: '/models' });
}

/** ItemList markup: the models whose pages are indexed (tracked, with a scored reading), in the table's default order. */
function itemListLd(models: ModelSummary[]) {
  const listed = sortModels(
    models.filter((m) => m.active && isPublishable(m)),
    DEFAULT_SORT,
  );
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `AI model APIs tested daily by ${site.name}`,
    numberOfItems: listed.length,
    itemListElement: listed.map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.name, url: `${site.url}/models/${m.id}` })),
  };
}

/*
 * The search and sort come from the URL (a GET form), and the list they ask for must be in the HTML
 * itself: a list behind <Suspense> streams into a hidden node that only React's inline script swaps in,
 * so without JavaScript the fallback would stay, and with it the fallback would show a list nobody asked
 * for until the swap. So `searchParams` is read at the top of the page, with no fallback in front of the
 * list, and `instant = false` opts the route out of the instant-navigation check that this trips; the
 * docs give exactly this case (node_modules/next/dist/docs/messages/instant-shell-url-data.md, "Allow
 * blocking route", "Opt the page out"). Each request renders the page; every read is cached
 * ('use cache' in ../_lib/data.ts).
 */
export const instant = false;

export default async function ModelsPage({ searchParams }: PageProps<'/models'>) {
  const [summary, records, params] = await Promise.all([loadSiteSummary(), loadLatestItemOutcomes(), searchParams]);
  const active = summary.models.filter((m) => m.active);
  const inactive = summary.models.filter((m) => !m.active);
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const query = (first(params.q) ?? '').trim().slice(0, MAX_QUERY);
  const sort = parseSort(first(params.sort), first(params.dir));
  // A form sent without JavaScript carries an empty `q=` when the search box is blank; drop it.
  if (params.q !== undefined && query === '') redirect(modelsHref(sort));

  return (
    <div className="page">
      {active.some(isPublishable) ? <JsonLd data={itemListLd(summary.models)} /> : null}
      <PageHeader
        title="Models"
        description={`Every model ${site.name} sends its test suite to each day, with its latest readings.`}
        meta={
          <>
            <span>{summary.lastRunDay ? `Last run ${formatDay(summary.lastRunDay)}` : 'No completed run yet'}</span>
            <span>
              {formatPlural(summary.suite.items, 'question')}, each sent {formatTimes(summary.suite.repsPerItem)} a day to every model
            </span>
          </>
        }
      />

      {active.length > 0 ? (
        <p className={`section-intro ${styles.intro}`}>
          Pass rate is the share of answers that passed their checks, with its 95% interval; days since change count
          from the last detected change in behaviour.
        </p>
      ) : null}

      <ModelsList active={active} inactive={inactive} records={records} latestDay={summary.lastRunDay} query={query} sort={sort} />
    </div>
  );
}

type ListProps = {
  active: ModelSummary[];
  inactive: ModelSummary[];
  records: Map<string, LatestItemOutcomes>;
  latestDay: string | null;
};

function ModelsList({ active, inactive, records, latestDay, query, sort }: ListProps & { query: string; sort: Sort }) {
  const words = searchWords(query);
  const shown = words.length > 0 ? active.filter((m) => matchesSearch(m, words)) : active;
  const shownInactive = words.length > 0 ? inactive.filter((m) => matchesSearch(m, words)) : inactive;
  const total = active.length + inactive.length;
  const found = shown.length + shownInactive.length;
  const clearHref = modelsHref(sort);
  const options = (SORT_OPTIONS.includes(sort.key) ? SORT_OPTIONS : [...SORT_OPTIONS, sort.key]).map((key) => ({
    value: key,
    label: SORT_LABELS[key],
  }));

  return (
    <>
      {active.length > 0 ? (
        <>
          <ModelsTableHead marks={shown.length > 0 ? presentMarks(shown, records) : null}>
            {/* The direction rides along only when it is not the sort's own first one, so a sort changed
                without JavaScript (Apply sends every field) starts in its own first direction. */}
            <ModelsToolbar query={query} sort={sort.key} dir={sort.dir === parseSort(sort.key, undefined).dir ? '' : sort.dir} options={options} />
          </ModelsTableHead>

          {words.length > 0 && found > 0 ? (
            <div className={styles.matches}>
              <p role="status">
                {found} of {formatPlural(total, 'model matches', 'models match')} &ldquo;{query}&rdquo;
              </p>
              <LinkButton variant="quiet" href={clearHref} scroll={false}>
                Clear
              </LinkButton>
            </div>
          ) : null}

          {shown.length > 0 ? (
            <ModelsTable models={shown} sort={sort} query={query || undefined} records={records} latestDay={latestDay} />
          ) : words.length > 0 && found === 0 ? (
            <div role="status">
              <EmptyState
                title={`No models match “${query}”`}
                action={
                  <LinkButton variant="secondary" href={clearHref} scroll={false}>
                    Show all models
                  </LinkButton>
                }
              >
                Search by a model&rsquo;s name, who made it, who serves it or its API model id. Check the spelling, or
                try fewer words.
              </EmptyState>
            </div>
          ) : null}
        </>
      ) : (
        <EmptyState title="No tracked models yet">
          Models appear here after their first daily run, each with its pass rate, state and the days since its last
          detected change. <Link href="/methodology">Read how the tests work</Link> in the meantime.
        </EmptyState>
      )}

      {shownInactive.length > 0 ? (
        <section className="section" aria-labelledby="inactive-title">
          <h2 id="inactive-title" className="section-title">
            No longer tracked
          </h2>
          <p className="section-intro">Dropped from the daily run. Their pages and history stay up.</p>
          <InactiveModelsTable models={shownInactive} />
        </section>
      ) : null}
    </>
  );
}
