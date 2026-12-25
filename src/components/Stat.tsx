import type { ReactNode } from 'react';
import styles from './Stat.module.css';

/** A row of stats as a description list. Children are <Stat>. */
export function StatGroup({ children, label }: { children: ReactNode; /** Optional accessible name. */ label?: string }) {
  return (
    <dl className={styles.group} aria-label={label}>
      {children}
    </dl>
  );
}

export interface StatProps {
  label: ReactNode;
  /** Already formatted with ./format (e.g. formatPercent). */
  value: ReactNode;
  /** The 95% interval, formatted, e.g. "84.1–89.0%". Printed under the value. */
  interval?: ReactNode;
  /** One short line of context: sample size, comparison day. */
  note?: ReactNode;
}

/** Label, value and its uncertainty. Use inside <StatGroup>. */
export function Stat({ label, value, interval, note }: StatProps) {
  return (
    <div className={styles.stat}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      {interval ? (
        <dd className={styles.interval}>
          <span className="visually-hidden">95% interval </span>
          {interval}
        </dd>
      ) : null}
      {note ? <dd className={styles.note}>{note}</dd> : null}
    </div>
  );
}
