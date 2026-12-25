import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** "No X yet": what is missing, in sentence case, no full stop. */
  title: string;
  /** One or two sentences: what will appear here and when. */
  children?: ReactNode;
  /** At most one secondary button or link. */
  action?: ReactNode;
  /** Inside a panel: one muted sentence, no box. The title and body run together. */
  inline?: boolean;
}

/**
 * The one empty state, in the place the data would occupy: a dashed box with the dotted no-reading mark, a
 * title, what will appear and when, and at most one secondary action. `inline` drops the box for use inside a panel.
 *
 *   <EmptyState title="No changes yet">Changes appear here the day the detector flags one.</EmptyState>
 */
export function EmptyState({ title, children, action, inline }: EmptyStateProps) {
  if (inline) {
    return (
      <div className={styles.empty} data-inline="">
        <p className={styles.sentence}>
          <span className={styles.inlineTitle}>{endSentence(title)}</span>
          {children ? <> {children}</> : null}
        </p>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
    );
  }
  return (
    <div className={styles.empty}>
      {/* The record key's own drawing for "No reading yet": the site's mark for something not there yet. */}
      <svg className={styles.mark} width="56" height="6" viewBox="0 0 56 6" aria-hidden="true" focusable="false">
        <path d="M1 3H55" />
      </svg>
      <p className="component-title">{title}</p>
      {children ? <div className={styles.body}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}

/** Inline, the title runs into the body as a sentence, so it needs its full stop. */
function endSentence(s: string) {
  return /[.!?]$/.test(s) ? s : `${s}.`;
}
