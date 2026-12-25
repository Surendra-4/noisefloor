import styles from './CalibrationProgress.module.css';

export interface CalibrationProgressProps {
  /** Days (or runs) measured so far. */
  done: number;
  /** Days (or runs) the detector needs before it can flag a change: detectConfig.minBaselineRate. Never hard-code. */
  total: number;
  /** day: public models ("Day 1 of 7"; the first tracked day reads Day 1). run: monitors ("Run 3 of 7"). */
  unit?: 'day' | 'run';
}

/**
 * How far the detector is through calibration: one segment per day or run, then "Day 3 of 7". An inline
 * element, so it can sit inside a sentence or a page-header signal.
 */
export function CalibrationProgress({ done, total, unit = 'day' }: CalibrationProgressProps) {
  const steps = Math.max(1, Math.round(total));
  const filled = Math.min(steps, Math.max(0, Math.round(done)));
  // A day counts from 1: on the first tracked day nothing is measured yet, and it still reads "Day 1 of 7".
  const shown = unit === 'day' ? Math.max(1, filled) : filled;
  return (
    <span className={styles.progress}>
      <span className={styles.segments} aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={styles.segment} data-done={i < filled ? '' : undefined} />
        ))}
      </span>
      {unit === 'day' ? (
        <span className={styles.label}>
          Day {shown} of {steps}
        </span>
      ) : (
        <span className={styles.label}>
          <span aria-hidden="true">
            Run {shown} of {steps}
          </span>
          <span className="visually-hidden">
            {shown} of {steps} calibration runs finished
          </span>
        </span>
      )}
    </span>
  );
}
