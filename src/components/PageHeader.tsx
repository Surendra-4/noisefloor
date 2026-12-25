import type { ReactNode } from 'react';
import { Breadcrumbs, type Crumb } from './Breadcrumbs';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  /** The page's <h1>. When it is plain text it also ends the breadcrumb trail. */
  title: ReactNode;
  breadcrumbs?: Crumb[];
  /** One or two plain sentences under the title. */
  description?: ReactNode;
  /** Buttons or links for the page's own actions: beside the title on wide screens, under it on phones. */
  actions?: ReactNode;
  /**
   * The state badge (<StateBadge size="md">) and/or day counter, shown right of the title block on wide
   * screens and under it on phones. Leave empty on plain app pages.
   */
  signal?: ReactNode;
  /** Small facts under the description (vendor, API model id, last run). */
  meta?: ReactNode;
  /** data (default): data and app pages. read: reading pages (methodology, docs, FAQ, guides, pricing); only the title grows. */
  size?: 'data' | 'read';
}

/**
 * The one page header (every page but home and auth): breadcrumbs, title, description, meta, signal, actions.
 * Breadcrumbs list parents only, never "Home"; top-level pages pass none.
 */
export function PageHeader({ title, breadcrumbs, description, actions, signal, meta, size = 'data' }: PageHeaderProps) {
  return (
    <header className={styles.header} data-size={size}>
      {breadcrumbs ? (
        <Breadcrumbs items={breadcrumbs} current={typeof title === 'string' ? title : undefined} />
      ) : null}
      <div className={styles.row}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {description ? <p className={styles.description}>{description}</p> : null}
          {meta ? <div className={styles.meta}>{meta}</div> : null}
        </div>
        {signal || actions ? (
          <div className={styles.side}>
            {signal ? <div className={styles.signal}>{signal}</div> : null}
            {actions ? <div className={styles.actions}>{actions}</div> : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
