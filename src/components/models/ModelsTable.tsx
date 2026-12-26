import Link from 'next/link';
import type { ReactNode } from 'react';
import { PROVIDERS } from '@/core/providers/registry';
import { CORE_SUITE } from '@/core/suite';
import type { ProviderId } from '@/core/types';
import type { LatestItemOutcomes } from '@/db/queries';
import type { ModelSummary } from '@/db/read-models';
import { Badge } from '../Badge';
import { RECORD_KEY_MARKS, RecordKey, RecordLine, RecordScale, type RecordKeyMark } from '../charts/RecordLine';
import { DataTable } from '../DataTable';
import { daysBetween, formatCount, formatDay, formatDays, formatInterval, formatPercent } from '../format';
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon } from '../icons';
import { LinkPending } from '../LinkPending';
import { SimulatedTag } from '../SimulatedTag';
import { STATUS_BADGES, StateBadge } from '../StateBadge';
import styles from './ModelsTable.module.css';
import { changedOn, changedWord, errorsOnlyLabel, hasReading, RECORD_CATEGORIES, recordLabel } from './record';

export const SORT_KEYS = ['name', 'days', 'quality', 'refusal', 'ttft', 'tps', 'cost', 'error_rate'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

/** The direction a column sorts in first: the better end on top. */
const FIRST_DIR: Record<SortKey, Sort['dir']> = {
  name: 'asc',
  days: 'desc',
  quality: 'desc',
  refusal: 'asc',
  ttft: 'asc',
  tps: 'desc',
  cost: 'asc',
  error_rate: 'asc',
};

/** What each sort key is called in the sort control. The table shows name, quality (as Pass rate) and days. */
export const SORT_LABELS: Record<SortKey, string> = {
  name: 'Name',
  days: 'Days since change',
  quality: 'Pass rate',
  refusal: 'Refusals',
  ttft: 'First token',
  tps: 'Output speed',
  cost: 'Cost per 1,000',
  error_rate: 'API errors',
};

export const DEFAULT_SORT: Sort = { key: 'name', dir: 'asc' };

export function parseSort(key: unknown, dir: unknown): Sort {
  if (typeof key !== 'string' || !(SORT_KEYS as readonly string[]).includes(key)) return DEFAULT_SORT;
  const k = key as SortKey;
  return { key: k, dir: dir === 'asc' || dir === 'desc' ? dir : FIRST_DIR[k] };
}

/** The models-page URL for a search and a sort; the default sort and an empty search stay out of it. */
export function modelsHref(sort: Sort, query?: string): string {
  const params = new URLSearchParams();
  if (query?.trim()) params.set('q', query.trim());
  if (sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) {
    params.set('sort', sort.key);
    params.set('dir', sort.dir);
  }
  const search = params.toString();
  return search ? `/models?${search}` : '/models';
}

/** Who serves a model, when that is not its own maker ("Cloudflare Workers AI" for Gemma on Cloudflare). */
export function servedBy(m: Pick<ModelSummary, 'provider' | 'vendor' | 'simulated'>): string | null {
  if (m.simulated) return null;
  const label = providerLabel(m.provider);
  return label.toLowerCase().startsWith(m.vendor.toLowerCase()) ? null : label;
}

/** A provider's display name ("OVHcloud AI Endpoints"), or its id when it has none. */
export function providerLabel(provider: string): string {
  return PROVIDERS[provider as ProviderId]?.label ?? provider;
}

/** The words of a search, lower-cased; empty for no search. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** True when every word of the search appears in the model's name, maker, provider (id or name) or API model id. */
export function matchesSearch(m: Pick<ModelSummary, 'name' | 'vendor' | 'provider' | 'apiModel'>, words: readonly string[]): boolean {
  const haystack = [m.name, m.vendor, m.provider, providerLabel(m.provider), m.apiModel].join(' ').toLowerCase();
  return words.every((w) => haystack.includes(w));
}

function sortValue(m: Pick<ModelSummary, 'name' | 'daysSinceChange' | 'latest'>, key: SortKey): number | string | null {
  switch (key) {
    case 'name':
      return m.name.toLowerCase();
    case 'days':
      return m.daysSinceChange;
    default:
      return m.latest[key]?.value ?? null;
  }
}

/**
 * Sorted copy; models without a value always go last. "days" sorts by `daysSinceChange`, which for a
 * model that never changed counts from its first tracked day, whatever words the cell shows.
 */
export function sortModels<M extends Pick<ModelSummary, 'name' | 'daysSinceChange' | 'latest'>>(models: readonly M[], { key, dir }: Sort): M[] {
  return [...models].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    const cmp = va < vb ? -1 : va > vb ? 1 : 0;
    return (dir === 'asc' ? cmp : -cmp) || a.name.localeCompare(b.name);
  });
}

/**
 * The record key's marks that the rows show, in the key's order, so a phone's key explains only what
 * is on screen (RecordKey lists every mark from sm up). "Answer passed" always stays.
 */
export function presentMarks(models: readonly ModelSummary[], outcomes?: ReadonlyMap<string, LatestItemOutcomes>): RecordKeyMark[] {
  const seen = new Set<RecordKeyMark>(['passed']);
  for (const m of models) {
    const record = outcomes?.get(m.id);
    const list = record?.outcomes ?? null;
    if (list === null) {
      seen.add('pending');
      continue;
    }
    if (list.some((o) => o !== null && o > 0)) seen.add('failed');
    if (list.some((o) => o === null)) seen.add('error');
    if (changedOn(m, record?.day)) seen.add('change');
  }
  return RECORD_KEY_MARKS.filter((k) => seen.has(k));
}

type DaysFields = Pick<ModelSummary, 'daysSinceChange' | 'neverChanged' | 'lastChange'>;

/**
 * Days since change as words first for a model that has never changed ("No change yet", then
 * "tracked 1 day"), so a new model's 0 never reads as "changed today"; the count only once a change
 * exists ("12 days since change", then the day it was detected). Sorting still uses the number.
 */
export function daysCell(m: DaysFields): { value: string; note: string } {
  if (m.daysSinceChange == null) return { value: '–', note: 'no reading yet' };
  // For a model that never changed the count runs from its first tracked day, which itself counts.
  if (m.neverChanged) return { value: 'No change yet', note: `tracked ${formatDays(m.daysSinceChange + 1)}` };
  return {
    value: `${formatDays(m.daysSinceChange)} since change`,
    note: m.lastChange ? `changed ${formatDay(m.lastChange.detectedDay, { year: false })}` : '',
  };
}

/**
 * The line under a models-list row's state: "tracked 12 days" for a model that never changed, "12 days
 * since change" once one exists. Nothing without a reading, and nothing on the day of a change, which
 * the badge and the record line's marker already say.
 */
export function daysNote(m: DaysFields): string | null {
  if (m.daysSinceChange == null) return null;
  if (!m.neverChanged && m.daysSinceChange === 0) return null;
  const { value, note } = daysCell(m);
  return m.neverChanged ? note : value;
}

/** A column head that is a sort link, so sorting needs no JavaScript. */
function SortHead({ column, label, sort, query, num, className }: { column: SortKey; label: string; sort: Sort; query?: string; num?: boolean; className?: string }) {
  const current = sort.key === column;
  const next: Sort = { key: column, dir: current ? (sort.dir === 'asc' ? 'desc' : 'asc') : FIRST_DIR[column] };
  const Arrow = sort.dir === 'asc' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <th
      scope="col"
      className={className}
      data-num={num ? '' : undefined}
      aria-sort={current ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <Link href={modelsHref(next, query)} scroll={false}>
        {label}
        {current ? <Arrow size={12} /> : <span className="visually-hidden">, sort</span>}
      </Link>
    </th>
  );
}

/**
 * The line above a table of record lines: the heading (home) or the toolbar (models page) at the left,
 * the record key at the right end from 64rem and under it below. `marks`: the key marks
 * the rows show (`presentMarks`); null leaves the key out, as when no row is shown.
 */
export function ModelsTableHead({ children, marks }: { children: ReactNode; marks: readonly RecordKeyMark[] | null }) {
  return (
    <div className={styles.head}>
      {children}
      {marks ? (
        <div className={styles.key}>
          <RecordKey marks={marks} />
        </div>
      ) : null}
    </div>
  );
}

export interface ModelsTableProps {
  models: ModelSummary[];
  /**
   * Models page: the sort in force. The rows are sorted by it and the Model and Pass rate heads become
   * sort links that keep the search. Omit (home) to keep the given order under plain heads.
   */
  sort?: Sort;
  /** The search in force; kept in the sort links. */
  query?: string;
  /** Each model's latest per-question record, keyed by model id. Adds the record-line column when given. */
  records?: ReadonlyMap<string, LatestItemOutcomes>;
  /** The site's latest run day: a row whose own last run is older says so, and a change detected before it gets its date. */
  latestDay?: string | null;
  /**
   * list (models page, default): the pass rate's 95% interval and the days since change sit under the
   * pass rate and the state. results (home): one value per cell, a pass rate only with its record line,
   * and the record lines draw in once.
   */
  variant?: 'list' | 'results';
  /** What the table lists, for screen readers. */
  caption?: string;
  /** The record column's name for screen readers, e.g. "Today’s 144 questions". */
  questionsLabel?: string;
  /** Repeats per question, for the record line's accessible name. */
  reps?: number;
}

/**
 * One row per model, in the same columns on the home page and the models page: model
 * with its maker | record line under the question scale | Pass rate | State | chevron. Each row links to
 * its model. Below 40rem each row stacks: name and state; maker and pass rate; the record line.
 * The last run day is in the page's header; a row names its own only when it is older than that.
 */
export function ModelsTable({ models, sort, query, records, latestDay, variant = 'list', caption, questionsLabel, reps }: ModelsTableProps) {
  const n = CORE_SUITE.items.length;
  const results = variant === 'results';
  const showRecord = results || records !== undefined;
  const rows = sort ? sortModels(models, sort) : models;
  return (
    <DataTable caption={caption ?? 'Tracked models, latest daily readings'} hideCaption className={styles.frame}>
      <thead>
        <tr>
          {sort ? (
            <SortHead column="name" label="Model" sort={sort} query={query} className={styles.modelHead} />
          ) : (
            <th scope="col" className={styles.modelHead}>
              Model
            </th>
          )}
          {showRecord ? (
            <th scope="col" className={styles.recordHead}>
              <span className="visually-hidden">{questionsLabel ?? `The latest run’s ${formatCount(n)} questions, in suite order`}</span>
              <RecordScale categories={RECORD_CATEGORIES} />
            </th>
          ) : null}
          {sort ? (
            <SortHead column="quality" label="Pass rate" sort={sort} query={query} num className={styles.rateHead} />
          ) : (
            <th scope="col" data-num="" className={styles.rateHead}>
              Pass rate
            </th>
          )}
          <th scope="col" className={styles.stateHead}>
            State
          </th>
          <th scope="col" data-chevron="">
            <span className="visually-hidden">Open</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m, i) => (
          <ModelRow
            key={m.id}
            model={m}
            record={showRecord ? (records?.get(m.id) ?? null) : undefined}
            latestDay={latestDay}
            results={results}
            reps={reps}
            index={i}
          />
        ))}
      </tbody>
    </DataTable>
  );
}

/** The state badge; a change detected before the latest run day says when ("Changed 6 Dec"). */
function RowState({ model, latestDay }: { model: ModelSummary; latestDay: string | null | undefined }) {
  const word = changedWord(model, latestDay);
  if (!word || word === STATUS_BADGES.changed.word) return <StateBadge status={model.status} size="sm" />;
  const spec = STATUS_BADGES.changed;
  return (
    <Badge tone={spec.tone} shape={spec.shape} size="sm" title={spec.meaning}>
      {word}
    </Badge>
  );
}

function ModelRow({
  model: m,
  record,
  latestDay,
  results,
  reps,
  index,
}: {
  model: ModelSummary;
  /** undefined: the table has no record column. null: no record for this model. */
  record: LatestItemOutcomes | null | undefined;
  latestDay: string | null | undefined;
  results: boolean;
  reps?: number;
  index: number;
}) {
  const href = `/models/${m.id}`;
  // A run of API errors only is not a reading: its line is the dotted "no reading" one, named as such.
  const errorsOnly = record?.outcomes != null && !hasReading(record.outcomes);
  const outcomes = hasReading(record?.outcomes) ? record.outcomes : null;
  const changed = changedOn(m, record?.day);
  // A row whose latest reading is older than the site's latest run says so: it is not that day's.
  const lastDay = record?.day ?? m.lastDay;
  const stale = lastDay && latestDay && lastDay < latestDay ? lastDay : null;
  const q = m.latest.quality;
  // The home page gives a pass rate only beside its record line.
  const rate = results && !outcomes ? null : (q?.value ?? null);
  // The rate is the latest valid day's. After a run of API errors only that is an earlier day, so it is dated.
  const rateDay = errorsOnly && q && record?.day && q.day < record.day ? q.day : null;
  const note = results ? null : daysNote(m);

  return (
    <tr className={styles.row}>
      <th scope="row" className={styles.model}>
        <Link href={href} className={styles.name} data-row-link="">
          {m.name}
          <LinkPending />
        </Link>
        <span className={styles.sub}>
          <span>
            {m.vendor}
            {stale ? `, last run ${formatDay(stale, { year: false })}` : null}
          </span>
          {m.simulated ? <SimulatedTag /> : null}
        </span>
      </th>
      {record !== undefined ? (
        <td className={styles.record}>
          <RecordLine
            outcomes={outcomes}
            changed={changed}
            label={recordLabel(outcomes, changed, reps)}
            pendingLabel={errorsOnly ? errorsOnlyLabel(record?.day) : !outcomes && record?.running ? 'First run in progress' : undefined}
            reveal={results && outcomes ? index : undefined}
            itemHref={(id) => `${href}#item-${id}`}
          />
        </td>
      ) : null}
      <td className={styles.rate} data-num="">
        {rate === null ? (
          <span className={styles.value}>
            <span aria-hidden="true" className={styles.missing}>
              –
            </span>
            <span className="visually-hidden">No reading yet</span>
          </span>
        ) : (
          <>
            <span className={styles.value}>
              {formatPercent(rate)}
              {/* Visible on phones, where the column head is hidden; screen readers hear it everywhere. */}
              <span className={styles.rateWord}> pass rate</span>
            </span>
            {!results && q && rateDay ? (
              <span className={styles.interval}>
                <span className="visually-hidden">measured on </span>
                {formatDay(rateDay, { year: false })}
              </span>
            ) : !results && q ? (
              <span className={styles.interval}>
                <span className="visually-hidden">95% interval </span>
                {formatInterval('quality', q.ciLow, q.ciHigh)}
              </span>
            ) : null}
          </>
        )}
      </td>
      <td className={styles.state}>
        <RowState model={m} latestDay={latestDay} />
        {note ? <span className={styles.stateNote}>{note}</span> : null}
      </td>
      <td data-chevron="" className={styles.go} aria-hidden="true">
        <ChevronRightIcon size={16} />
      </td>
    </tr>
  );
}

/** Models no longer tracked: their history stays readable. */
export function InactiveModelsTable({ models }: { models: ModelSummary[] }) {
  return (
    <DataTable caption="Models no longer tracked" density="dense" hideCaption>
      <thead>
        <tr>
          <th scope="col">Model</th>
          <th scope="col">Tracked</th>
          <th scope="col" data-num="">
            Pass rate
          </th>
          <th scope="col" data-chevron="">
            <span className="visually-hidden">Open</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {models.map((m) => (
          <tr key={m.id}>
            <th scope="row" className={styles.inactiveModel}>
              <Link href={`/models/${m.id}`} data-row-link="">
                {m.name}
                <LinkPending />
              </Link>{' '}
              <span className={styles.inlineMaker}>{m.vendor}</span> {m.simulated ? <SimulatedTag /> : null}
            </th>
            <td>
              {m.firstDay ? `${formatDay(m.firstDay)} to ${formatDay(m.lastDay)}` : 'No readings'}
              {m.firstDay && m.lastDay ? ` (${formatDays(daysBetween(m.firstDay, m.lastDay) + 1)})` : ''}
            </td>
            <td data-num="">{formatPercent(m.latest.quality?.value)}</td>
            <td data-chevron="" aria-hidden="true">
              <ChevronRightIcon size={16} />
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
