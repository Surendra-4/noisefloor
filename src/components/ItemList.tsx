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
  /**
   * What the row's own action answered (a test alert's result), on a line of its own under the row, so the
   * buttons stay where they are. It may be a form that holds only hidden fields until there is a message:
   * the line takes no room until it holds one.
   */
  result?: ReactNode;
  /** Fragment target for links such as /account#password. */
  id?: string;
}

/** One saved thing: icon, name, facts, and its actions at the right. */
export function Item({ icon, title, tag, children, actions, result, id }: ItemProps) {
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
      {result ? <div className={styles.result}>{result}</div> : null}
    </li>
  );
}

/**
 * One line of facts under an item's title. `help` marks a sentence that explains what to do or why (not a
 * fact about the item): it is set like field help, a step larger on phones.
 */
export function ItemMeta({ children, help }: { children: ReactNode; help?: boolean }) {
  return (
    <p className={styles.meta} data-help={help ? '' : undefined}>
      {children}
    </p>
  );
}
