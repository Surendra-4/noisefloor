import type { ReactNode } from 'react';
import { ChevronDownIcon } from '../icons';
import styles from './Disclosure.module.css';

/**
 * A folded block inside the reading column, for material a reader may skip. `summary` may hold a
 * heading (the FAQ puts each question's <h3> there, so its id stays a link target). The browser may open
 * it before hydration (a fragment link, an early tap), so its `open` attribute is allowed to differ from
 * the server's; `open` is the starting state only (pass a fixed value, never state), so React never
 * rewrites it and never closes what the visitor opened.
 */
export function Disclosure({
  summary,
  children,
  open,
  className,
}: {
  summary: ReactNode;
  children: ReactNode;
  /** Start open. */
  open?: boolean;
  /** Extra class for placement by the caller. */
  className?: string;
}) {
  return (
    <details className={className ? `${styles.details} ${className}` : styles.details} open={open} data-reveal="" suppressHydrationWarning>
      <summary className={styles.summary}>
        {summary}
        <ChevronDownIcon size={16} className={styles.chevron} />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
