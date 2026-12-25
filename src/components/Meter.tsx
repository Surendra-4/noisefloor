import type { ReactNode } from 'react';
import styles from './Meter.module.css';

export interface MeterProps {
  /** How many are used, done or measured. */
  value: number;
  /** How many there can be. One segment each, so keep it small (a plan limit, the calibration days). */
  max: number;
  /** The words after the segments. Defaults to "1 of 5". */
  children?: ReactNode;
  /** Read out in place of the visible words when they need context, e.g. "1 of 5 provider keys saved". */
  label?: string;
}

/**
 * A count against a small limit: one segment per unit, the used ones in ink, then the count in words.
 * An inline element, so it can sit in a sentence, a panel head or a page-header line. The segments are
 * decoration for the words beside them; the words carry the number.
 */
export function Meter({ value, max, children, label }: MeterProps) {
  const steps = Math.max(1, Math.round(max));
  const filled = Math.min(steps, Math.max(0, Math.round(value)));
  const words = children ?? `${filled} of ${steps}`;
  return (
    <span className={styles.meter}>
      <span className={styles.segments} aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={styles.segment} data-done={i < filled ? '' : undefined} />
        ))}
      </span>
      {label ? (
        <span className={styles.label}>
          <span aria-hidden="true">{words}</span>
          <span className="visually-hidden">{label}</span>
        </span>
      ) : (
        <span className={styles.label}>{words}</span>
      )}
    </span>
  );
}
