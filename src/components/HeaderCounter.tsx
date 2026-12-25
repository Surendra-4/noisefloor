import styles from './HeaderCounter.module.css';

/**
 * The page header's counter (days or runs since the last change): one plain, tabular number with its
 * caption on the same baseline. Screen readers hear `label` in place of both.
 */
export function HeaderCounter({ value, caption, label }: { value: number; caption: string; label: string }) {
  return (
    <p className={styles.counter}>
      <span className="visually-hidden">{label}</span>
      <span className={styles.value} aria-hidden="true">
        {Math.max(0, Math.round(value))}
      </span>
      <span className={styles.caption} aria-hidden="true">
        {caption}
      </span>
    </p>
  );
}
