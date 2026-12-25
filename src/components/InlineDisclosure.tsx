import type { ReactNode } from 'react';
import { ChevronDownIcon } from './icons';
import styles from './InlineDisclosure.module.css';

export interface InlineDisclosureProps {
  /** What opens: "Show the data table", "Show the other 110 questions". */
  label: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * The one inline disclosure: a link-coloured label with a chevron that turns when open. A native
 * <details>/<summary>, so it works without JavaScript. Full-row questions (FAQ) use Disclosure instead.
 * The browser may open it before hydration (a fragment link, an early click), so its `open` attribute is
 * allowed to differ from the server's.
 */
export function InlineDisclosure({ label, children, className }: InlineDisclosureProps) {
  return (
    <details className={className ? `${styles.disclosure} ${className}` : styles.disclosure} data-reveal="" suppressHydrationWarning>
      <summary className={styles.summary}>
        <span className={styles.label}>{label}</span>
        <ChevronDownIcon size={16} className={styles.chevron} />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
