import Link from 'next/link';
import { ChevronRightIcon } from './icons';
import styles from './Breadcrumbs.module.css';

export interface Crumb {
  href: string;
  label: string;
}

export interface BreadcrumbsProps {
  /** The pages above this one, outermost first. */
  items: Crumb[];
  /** This page's name, shown last and not linked. PageHeader passes its title when the title is plain text. */
  current?: string;
}

/**
 * Where this page sits: ancestor links separated by chevrons, then the current page. Parents only: the trail
 * never starts with "Home" (the brand link is home), so a crumb to "/" is dropped, and top-level pages pass none.
 */
export function Breadcrumbs({ items: given, current }: BreadcrumbsProps) {
  const items = given.filter((c) => c.href !== '/');
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb">
      <ol className={styles.list}>
        {items.map((c, i) => (
          <li key={c.href}>
            <Link href={c.href}>{c.label}</Link>
            {current || i < items.length - 1 ? <ChevronRightIcon size={12} className={styles.separator} /> : null}
          </li>
        ))}
        {current ? (
          <li>
            <span className={styles.current} aria-current="page">
              {current}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
