import type { ReactNode } from 'react';
import styles from './ItemList.module.css';

/** A list of saved things (keys, channels, sign-in details) as rows split by hairlines. Children are <Item>. */
export function ItemList({ label, children }: { /** Accessible name: "Saved keys". */ label: string; children: ReactNode }) {
  return (
    <ul className={styles.list} aria-label={label}>
      {children}
    </ul>
  );
}

export interface ItemProps {
  /** An icon from ./icons that names the kind of thing (a key, an email address, a webhook). */
  icon?: ReactNode;
  /** The thing's own name. */
  title: ReactNode;
  /** A badge or tag on the title's line. */
  tag?: ReactNode;
  /** Short facts under the title: one <ItemMeta> per line. */
  children?: ReactNode;
  /** The row's buttons: at the right from 640px, under the text on phones. */
  actions?: ReactNode;
  /** Fragment target for links such as /account#password. */
  id?: string;
}

/** One saved thing: icon, name, facts, and its actions at the right. */
export function Item({ icon, title, tag, children, actions, id }: ItemProps) {
  return (
    <li id={id} className={styles.item} data-icon={icon ? '' : undefined}>
      {icon ? <span className={styles.icon}>{icon}</span> : null}
      <div className={styles.text}>
        <p className={styles.titleLine}>
          <span className={styles.title}>{title}</span>
          {tag}
        </p>
        {children}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </li>
  );
}

/** One line of facts under an item's title. */
export function ItemMeta({ children }: { children: ReactNode }) {
  return <p className={styles.meta}>{children}</p>;
}
