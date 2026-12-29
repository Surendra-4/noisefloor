import type { ChangeKind, ChangeSummary, ModelSummary } from '@/db/read-models';
import { LinkButton } from '../Button';
import { EmptyState } from '../EmptyState';
import { formatDay } from '../format';
import { SegmentedNav } from '../SegmentedNav';
import { ChangeLog } from './ChangeLog';
import { labelledName } from './describe';
import { ModelFilter } from './ModelFilter';
import styles from './ChangesRecord.module.css';

export interface ChangesFilter {
  kind: ChangeKind | null;
  modelId: string | null;
}

export interface ChangesRecordProps {
  /** Every event, newest first. */
  changes: ChangeSummary[];
  models: ModelSummary[];
  filter: ChangesFilter;
  falseAlarmsPerYear: number;
}

const KINDS: ChangeKind[] = ['shift', 'anomaly', 'alias'];
/** Short enough for four segments to fit a phone; the badges and the key below use the full names. */
const FILTER_LABELS: Record<ChangeKind, string> = { shift: 'Shifts', anomaly: 'One-day', alias: 'Re-points' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What the empty list says: it names only the filters that are in force. */
function noMatch({ kind, modelId }: ChangesFilter): { title: string; text: string } {
  const what = kind ? 'Nothing of this kind has been flagged' : 'Nothing has been flagged';
  return {
    title: kind && modelId ? 'No changes match these filters' : 'No changes match this filter',
    text: modelId ? `${what} for this model.` : `${what}.`,
  };
}

const href = (f: ChangesFilter) => {
  const q = new URLSearchParams();
  if (f.kind) q.set('kind', f.kind);
  if (f.modelId) q.set('model', f.modelId);
  const s = q.toString();
  return s ? `/changes?${s}` : '/changes';
};

/** The filters and the month-by-month record. Filters are plain links and a GET form, so they work without JavaScript. */
export function ChangesRecord({ changes, models, filter, falseAlarmsPerYear }: ChangesRecordProps) {
  const forModel = filter.modelId ? changes.filter((c) => c.modelId === filter.modelId) : changes;
  const shown = filter.kind ? forModel.filter((c) => c.kind === filter.kind) : forModel;

  return (
    <div className={styles.record}>
      {changes.length > 0 ? (
        <div className={styles.filters}>
          <SegmentedNav
            label="Kind of change"
            items={[
              { href: href({ ...filter, kind: null }), label: 'All', current: !filter.kind },
              ...KINDS.map((kind) => ({ href: href({ ...filter, kind }), label: FILTER_LABELS[kind], current: filter.kind === kind })),
            ]}
          />
          <ModelFilter
            kind={filter.kind}
            modelId={filter.modelId ?? ''}
            options={models.map((m) => ({ value: m.id, label: labelledName(m.name, m.simulated) }))}
          />
        </div>
      ) : null}

      {changes.length === 0 ? (
        <NothingYet models={models} falseAlarmsPerYear={falseAlarmsPerYear} />
      ) : shown.length === 0 ? (
        <EmptyState
          title={noMatch(filter).title}
          action={
            <LinkButton href="/changes" variant="secondary">
              Show every change
            </LinkButton>
          }
        >
          {noMatch(filter).text}
        </EmptyState>
      ) : (
        byMonth(shown).map(([month, list]) => {
          const [y, m] = month.split('-').map(Number);
          const heading = `${MONTHS[m - 1]} ${y}`;
          return (
            <section key={month} className={`section ${styles.month}`} aria-labelledby={`m-${month}`}>
              <h2 id={`m-${month}`} className="section-title">
                {heading}
              </h2>
              <ChangeLog changes={list} label={`Changes detected in ${heading}`} hideModel={filter.modelId != null} />
            </section>
          );
        })
      )}
    </div>
  );
}

/** The honest empty record: when tracking began, why nothing is listed, and where flags will appear. */
function NothingYet({ models, falseAlarmsPerYear }: { models: ModelSummary[]; falseAlarmsPerYear: number }) {
  const tracked = models.filter((m) => m.active && m.firstDay);
  const real = tracked.filter((m) => !m.simulated);
  const began = (real.length > 0 ? real : tracked).map((m) => m.firstDay!).sort()[0] ?? null;
  const allCalibrating = tracked.length > 0 && tracked.every((m) => m.status === 'calibrating');

  return (
    <EmptyState
      title="No changes yet"
      action={
        <LinkButton href="/methodology" variant="secondary">
          How the detector works
        </LinkButton>
      }
    >
      <p>
        {began ? `Tracking began ${formatDay(began)}.` : 'The first readings are posted after the first daily run.'}
        {allCalibrating ? ' Every tracked model is still calibrating, measuring its normal variation, so no change can be flagged yet.' : null}
      </p>
      <p>
        A change is flagged only when a model&rsquo;s results move further, and for longer, than its normal day-to-day
        variation, with the threshold set so that about{' '}
        {falseAlarmsPerYear === 1 ? 'one false alarm' : `${falseAlarmsPerYear} false alarms`} a year is expected across
        all tracked models. When something is flagged it is listed here with its size, its 95% interval and the evidence,
        and posted to the <a href="/changes.xml">change feed</a> the same day.
      </p>
    </EmptyState>
  );
}

/** Group by month of detection; an anomaly folded under a listed shift goes with that shift. */
function byMonth(changes: ChangeSummary[]): Array<[string, ChangeSummary[]]> {
  const byId = new Map(changes.map((c) => [c.id, c]));
  const groups = new Map<string, ChangeSummary[]>();
  for (const c of changes) {
    const anchor = (c.partOfShift && byId.get(c.partOfShift)) || c;
    const key = anchor.detectedDay.slice(0, 7);
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  }
  return [...groups.entries()];
}
