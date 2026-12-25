import type { AriaRole, ReactNode } from 'react';
import { StateShape } from './Badge';
import styles from './Callout.module.css';

const DEFAULTS = {
  notice: { word: 'Notice', shape: 'circle' },
  caution: { word: 'Caution', shape: 'diamond' },
  changed: { word: 'Changed', shape: 'triangle' },
  ok: { word: 'No change', shape: 'circle' },
} as const;

export interface CalloutProps {
  /** notice (neutral): information and limits. caution (amber): watch this. changed (red). ok (green). */
  variant: keyof typeof DEFAULTS;
  /**
   * md (default): a section-level callout with an optional title. sm: one line or two of status (form result,
   * group warning, run status, demo notice): tighter padding, smaller radius, no title.
   */
  size?: 'md' | 'sm';
  /** The variant's word, announced to screen readers before the title ("Notice: …"); never shown. Defaults to the variant's word. */
  word?: string;
  /** Heading of the callout (md only). */
  title?: ReactNode;
  /** Heading level for `title`; pick the one that fits the page outline. */
  titleAs?: 'h1' | 'h2' | 'h3' | 'h4' | 'p';
  /** Element for the whole callout: `aside` for callouts beside content, `section` for a page section. */
  as?: 'aside' | 'section' | 'div';
  /** `status` for results announced politely, `alert` for errors that need attention now. */
  role?: AriaRole;
  className?: string;
  children?: ReactNode;
}

/** The one callout: a bordered, tinted box with the variant's shape beside its title and body. Text stays neutral. */
export function Callout({
  variant,
  size = 'md',
  word,
  title,
  titleAs: Title = 'h2',
  as: As = 'aside',
  role,
  className,
  children,
}: CalloutProps) {
  const spec = DEFAULTS[variant];
  const prefix = <span className="visually-hidden">{`${word ?? spec.word}: `}</span>;
  const showTitle = Boolean(title) && size === 'md';
  return (
    <As
      className={className ? `${styles.callout} ${className}` : styles.callout}
      data-variant={variant}
      data-size={size}
      role={role}
    >
      <span className={styles.mark} data-line={showTitle ? 'title' : 'body'}>
        <StateShape shape={spec.shape} size={size === 'sm' ? 14 : 16} />
      </span>
      <div className={styles.panel}>
        {showTitle ? (
          <Title className="component-title">
            {prefix}
            {title}
          </Title>
        ) : (
          prefix
        )}
        {/* sm has no heading: a title passed anyway leads the text in the body's weight, so nothing is lost. */}
        {title && !showTitle ? <p className={styles.lead}>{title}</p> : null}
        {children}
      </div>
    </As>
  );
}
