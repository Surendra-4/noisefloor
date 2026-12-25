import Link from 'next/link';
import type { ChangeSummary } from '@/db/read-models';
import { formatChangeSize, formatDay, formatMetric, toMetricKey } from '../format';
import { ChevronRightIcon } from '../icons';
import { SimulatedTag } from '../SimulatedTag';
import { StateBadge } from '../StateBadge';
import { changeTitle, isBehaviourChange } from './describe';
import styles from './ChangeLog.module.css';

export interface ChangeLogProps {
  /** Newest first. */
  changes: ChangeSummary[];
  /** Accessible name for the list. */
  label: string;
  /** Leave the model name out of each row (on a model's own page). */
  hideModel?: boolean;
}

/**
 * Flagged changes as plain rows (date, kind, title and a one-line summary), each a link to its
 * evidence page. A one-day anomaly that turned out to be the start of a sustained shift is folded
 * under that shift's row rather than listed on its own. Renders nothing for an empty list: callers
 * say why there is nothing to show. Lays itself out by its own width, so it fits a narrow column.
 */
export function ChangeLog({ changes, label, hideModel }: ChangeLogProps) {
  if (changes.length === 0) return null;
  const ids = new Set(changes.map((c) => c.id));
  const folded = (c: ChangeSummary) => c.partOfShift != null && ids.has(c.partOfShift);
  const partsOf = (shift: ChangeSummary) => changes.filter((c) => c.partOfShift === shift.id).reverse();

  return (
    <ol className={styles.log} aria-label={label}>
      {changes
        .filter((c) => !folded(c))
        .map((c) => (
          <li key={c.id} className={styles.entry}>
            <Row change={c} parts={partsOf(c)} hideModel={hideModel} />
          </li>
        ))}
    </ol>
  );
}

function Row({ change: c, parts, hideModel }: { change: ChangeSummary; parts: ChangeSummary[]; hideModel?: boolean }) {
  return (
    <>
      <span className={styles.date}>{formatDay(c.detectedDay)}</span>
      <span className={styles.kind}>
        <StateBadge kind={c.kind} size="sm" />
      </span>
      <div className={styles.main}>
        <p className={styles.head}>
          <Link href={`/changes/${c.id}`} className={styles.title}>
            {hideModel ? withoutModel(c) : changeTitle(c)}
          </Link>
          {c.simulated && !hideModel ? <SimulatedTag /> : null}
        </p>
        <p className={styles.summary}>{summary(c, hideModel)}</p>
        {parts.length > 0 ? (
          <p className={styles.parts}>
            Began as {parts.length === 1 ? 'a one-day anomaly' : `${parts.length} one-day anomalies`}:{' '}
            {parts.map((p, i) => (
              <span key={p.id}>
                {i > 0 ? ', ' : null}
                <Link href={`/changes/${p.id}`}>{formatDay(p.detectedDay, { year: false })}</Link>
              </span>
            ))}
          </p>
        ) : null}
      </div>
      <ChevronRightIcon size={16} className={styles.chevron} />
    </>
  );
}

/** "Quality dropped" from "Meridian Pro: quality dropped", for rows on the model's own page. */
function withoutModel(c: ChangeSummary): string {
  const title = changeTitle(c);
  const prefix = `${c.modelName}: `;
  const rest = title.startsWith(prefix) ? title.slice(prefix.length) : title;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Keeps a short phrase ("began 6 Dec", "+9.3 pts") on one line. */
const nb = (text: string) => text.replace(/ /g, '\u00a0');

/** One line of the stored numbers: size and interval, when it began, and who makes the model. */
function summary(c: ChangeSummary, hideModel?: boolean): string {
  const metric = toMetricKey(c.metric);
  const parts: string[] = [];
  if (c.kind === 'alias') {
    parts.push('The alias started serving a different underlying model');
  } else if (c.kind === 'anomaly') {
    parts.push(`${nb(formatMetric(metric, c.after))} on the day, against a normal level of ${nb(formatMetric(metric, c.before))}`);
  } else {
    const size = formatChangeSize(metric, c);
    parts.push(`${nb(size.estimate)}${size.relative ? ` (${nb(size.relative)})` : ''}`);
    if (size.interval) parts.push(size.interval.replace(/ (\S+)$/, '\u00a0$1'));
    if (c.onsetDay !== c.detectedDay) parts.push(nb(`began ${formatDay(c.onsetDay, { year: false })}`));
    if (!isBehaviourChange(c)) parts.push(metric === 'ttft' || metric === 'tps' ? 'speed change only' : 'not a behaviour change');
  }
  if (!hideModel) parts.push(c.vendor);
  // The separator stays with the phrase before it, so no line starts with a dot.
  return parts.join('\u00a0· ');
}
