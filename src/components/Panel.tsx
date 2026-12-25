import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Panel.module.css';

export type PanelProps = {
  /** section for a titled group of content, article for a self-contained item, div otherwise. */
  as?: 'section' | 'div' | 'article';
  className?: string;
  children: ReactNode;
} & HTMLAttributes<HTMLElement>;

/**
 * The one panel: a hairline frame with even padding. Use it for account sections, plans, setup summaries and
 * answer boxes. Nothing framed goes directly inside it except a callout or a control.
 */
export function Panel({ as: As = 'section', className, children, ...rest }: PanelProps) {
  return (
    <As className={className ? `${styles.panel} ${className}` : styles.panel} {...rest}>
      {children}
    </As>
  );
}
