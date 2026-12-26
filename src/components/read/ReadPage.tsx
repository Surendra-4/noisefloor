import type { ReactNode } from 'react';
import type { Crumb } from '../Breadcrumbs';
import { PageHeader } from '../PageHeader';
import contents from './contents.module.css';
import { Disclosure } from './Disclosure';
import { OpenOnHash } from './OpenOnHash';
import styles from './ReadPage.module.css';

export interface TocEntry {
  id: string;
  label: string;
  /** Subsections, shown indented. */
  children?: TocEntry[];
}

export interface ReadPageProps {
  title: ReactNode;
  /** The opening that answers the reader's question, one or two sentences: the header's description. */
  lede?: ReactNode;
  /** Parent pages only: never "Home", none on a top-level page. */
  breadcrumbs?: Crumb[];
  /** Small facts: last updated, suite version. */
  meta?: ReactNode;
  /** In-page contents. Shown as a sticky aside on wide screens and a folded list on phones. */
  toc?: TocEntry[];
  /** Replaces the contents aside (the docs use it for their page list). Also shown folded on phones. */
  rail?: ReactNode;
  /** Label for the aside and the folded list. */
  railLabel?: string;
  children: ReactNode;
}

/**
 * The frame for every Read page: the shared page header at reading size, then a left-aligned reading
 * column with an optional contents aside to its right on wide screens (folded above the text on narrower
 * ones). The body goes in as children and is set in the shared `.prose` column.
 */
export function ReadPage({ title, lede, breadcrumbs, meta, toc, rail, railLabel = 'Contents', children }: ReadPageProps) {
  const nav = rail ?? (toc && toc.length > 0 ? <Contents entries={toc} /> : null);
  return (
    <div className="page">
      <PageHeader size="read" title={title} description={lede} breadcrumbs={breadcrumbs} meta={meta} />
      <div className={styles.layout} data-rail={nav ? '' : undefined}>
        {nav ? (
          <>
            <Disclosure className={styles.folded} summary={railLabel}>
              {nav}
            </Disclosure>
            <aside className={styles.rail} aria-label={railLabel}>
              <p className={contents.title} aria-hidden="true">
                {railLabel}
              </p>
              {nav}
            </aside>
          </>
        ) : null}
        <article className={`prose ${styles.column}`}>{children}</article>
      </div>
      <OpenOnHash />
    </div>
  );
}

/** A list of in-page links, one level of nesting. */
export function Contents({ entries }: { entries: TocEntry[] }) {
  return (
    <nav aria-label="On this page">
      <ol className={contents.list}>
        {entries.map((e) => (
          <li key={e.id}>
            <a href={`#${e.id}`}>{e.label}</a>
            {e.children?.length ? (
              <ol>
                {e.children.map((c) => (
                  <li key={c.id}>
                    <a href={`#${c.id}`}>{c.label}</a>
                  </li>
                ))}
              </ol>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * A table in the reading column, in the data-table look: a hairline frame that scrolls sideways on a
 * narrow screen (focusable, so the keyboard can scroll it too). Children are <thead> and <tbody>; mark
 * number cells `data-num`, and cells that must stay on one line `data-nowrap`. Tables of five or more
 * columns take the reading layout's full width on wide screens; `wide` does the same for a narrower table
 * whose cells cannot wrap (API addresses). `dense` sets 2.5rem rows, like DataTable's, for long tables of
 * figures (the audit).
 */
export function ProseTable({
  caption,
  hideCaption,
  wide,
  dense,
  children,
}: {
  caption: string;
  hideCaption?: boolean;
  wide?: boolean;
  dense?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.tableFrame} role="region" aria-label={caption} tabIndex={0} data-wide={wide ? '' : undefined}>
      <table data-dense={dense ? '' : undefined}>
        <caption className={hideCaption ? 'visually-hidden' : undefined}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
