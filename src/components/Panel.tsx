import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Panel.module.css';

export type PanelProps = {
  /** section for a titled group of content, article for a self-contained item, div otherwise. */
  as?: 'section' | 'div' | 'article';
  /**
   * No padding of its own: the panel is built from PanelHead, PanelBody, an ItemList or FormDisclosure and
   * PanelFoot, which carry the padding, so rows and the foot band run to the frame.
   */
  flush?: boolean;
  className?: string;
  children: ReactNode;
} & HTMLAttributes<HTMLElement>;

/**
 * The one panel: a hairline frame with even padding. Use it for account sections, plans, setup summaries and
 * answer boxes. Nothing framed goes directly inside it except a callout or a control.
 *
 *   <Panel as="section" flush aria-labelledby="keys-heading">
 *     <PanelHead title="Provider keys" titleId="keys-heading" intro="…" aside={<Meter value={1} max={5} />} />
 *     <ItemList label="Saved keys">…</ItemList>
 *     <PanelFoot note="Keys are encrypted before they are stored.">…</PanelFoot>
 *   </Panel>
 */
export function Panel({ as: As = 'section', flush, className, children, ...rest }: PanelProps) {
  return (
    <As className={className ? `${styles.panel} ${className}` : styles.panel} data-flush={flush ? '' : undefined} {...rest}>
      {children}
    </As>
  );
}

export interface PanelHeadProps {
  /** The panel's heading, sentence case, no full stop. */
  title: ReactNode;
  /** Id for the heading, so the panel can point at it with aria-labelledby. */
  titleId?: string;
  /** One or two sentences under the title. */
  intro?: ReactNode;
  /** A count or a state at the right end of the title line: a Meter or a Badge. Never a button. */
  aside?: ReactNode;
}

/** The top of a flush panel: its heading and intro, with a count or state at the right. */
export function PanelHead({ title, titleId, intro, aside }: PanelHeadProps) {
  return (
    <div className={styles.head}>
      <div className={styles.headText}>
        <h2 id={titleId} className="section-title">
          {title}
        </h2>
        {intro ? <p className={styles.intro}>{intro}</p> : null}
      </div>
      {aside ? <div className={styles.headAside}>{aside}</div> : null}
    </div>
  );
}

/** Free content inside a flush panel, at the panel's padding. */
export function PanelBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className ? `${styles.body} ${className}` : styles.body}>{children}</div>;
}

export interface PanelFootProps {
  /** One sentence about what the panel's action does, or a fact about what is stored. */
  note?: ReactNode;
  /** The panel's own buttons, at the right. */
  children?: ReactNode;
}

/** The bottom band of a flush panel, on the subtle ground: a note at the left, the panel's action at the right. */
export function PanelFoot({ note, children }: PanelFootProps) {
  return (
    <div className={styles.foot}>
      {note ? <p className={styles.footNote}>{note}</p> : null}
      {children ? <div className={styles.footActions}>{children}</div> : null}
    </div>
  );
}
