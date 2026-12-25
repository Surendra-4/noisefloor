import Link from 'next/link';
import styles from './SegmentedNav.module.css';

export interface SegmentedNavProps {
  /** Names the choice for assistive tech, e.g. "Metric". */
  label: string;
  /** One link per option. Exactly one should be `current`. Works without JavaScript (plain links). */
  items: Array<{ href: string; label: string; current?: boolean }>;
}

/** A segmented control made of links, for switching a page's view (metric, range) via the URL. */
export function SegmentedNav({ label, items }: SegmentedNavProps) {
  return (
    <nav aria-label={label} className={styles.nav}>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className={styles.item}
              aria-current={item.current ? 'page' : undefined}
              scroll={false}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
