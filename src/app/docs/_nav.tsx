import Link from 'next/link';
import { Contents, type TocEntry } from '@/components/read/ReadPage';
import styles from './docs.module.css';

export const DOC_PAGES = [
  { href: '/docs', label: 'Set up a monitor' },
  { href: '/docs/checks', label: 'Check reference' },
  { href: '/docs/alerts', label: 'Alerts and webhooks' },
  { href: '/docs/api', label: 'Public data API' },
] as const;

export type DocHref = (typeof DOC_PAGES)[number]['href'];

/** The docs rail: every docs page, with the current page's sections listed under it. */
export function DocsRail({ current, toc }: { current: DocHref; toc: TocEntry[] }) {
  return (
    <nav aria-label="Docs">
      <ol className={styles.pages}>
        {DOC_PAGES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} aria-current={p.href === current ? 'page' : undefined} className={styles.page}>
              {p.label}
            </Link>
            {p.href === current ? (
              <div className={styles.sections}>
                <Contents entries={toc} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Previous and next docs pages, at the foot of each page. */
export function DocsPager({ current }: { current: DocHref }) {
  const i = DOC_PAGES.findIndex((p) => p.href === current);
  const prev = DOC_PAGES[i - 1];
  const next = DOC_PAGES[i + 1];
  return (
    <nav aria-label="Docs pages" className={styles.pager}>
      {prev ? (
        <Link href={prev.href} className={styles.pagerLink}>
          <span className={styles.pagerDir}>Previous</span>
          {prev.label}
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link href={next.href} className={styles.pagerLink} data-next="">
          <span className={styles.pagerDir}>Next</span>
          {next.label}
        </Link>
      ) : null}
    </nav>
  );
}

/** The trail above a docs sub-page: its parent only. The docs index is top-level and has none. */
export const docsSubCrumbs = [{ href: '/docs', label: 'Docs' }];
