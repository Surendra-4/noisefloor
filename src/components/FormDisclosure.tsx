import type { ReactNode } from 'react';
import { ChevronDownIcon, PlusIcon } from './icons';
import styles from './FormDisclosure.module.css';

export interface FormDisclosureProps {
  /** What opens, as an action: "Add provider key", "Change password". */
  label: string;
  /**
   * Open at first render: when the list above is empty, or when the form inside has a result to show.
   * It is the starting state and the server's answer, not live state: the visitor's own opening and
   * closing is left alone, and React only rewrites it when this value changes.
   */
  open?: boolean;
  /**
   * Forms that share a name close each other, so a view never shows two open forms (and two primary
   * buttons) at once.
   */
  group?: string;
  /** add: a plus that turns to a cross (default). edit: a chevron after the label that turns when open, for "Change password". */
  kind?: 'add' | 'edit';
  /** Fragment target, so a link such as /account#password lands on it. */
  id?: string;
  /**
   * Called when the form closes (its summary, a Cancel, or another form of the group opening), e.g. to
   * clear the last result so it opens fresh. Only from a client component.
   */
  onClose?: () => void;
  children: ReactNode;
}

/**
 * A form behind its own action, as the last row of a list: "+ Add provider key" opens the form in place.
 * A native <details>, so it opens without JavaScript; the form inside keeps the view's one primary button.
 */
export function FormDisclosure({ label, open, group, kind = 'add', id, onClose, children }: FormDisclosureProps) {
  return (
    <details
      id={id}
      className={styles.disclosure}
      name={group}
      open={open}
      data-reveal=""
      suppressHydrationWarning
      onToggle={
        onClose
          ? (event) => {
              if (!event.currentTarget.open) onClose();
            }
          : undefined
      }
    >
      <summary className={styles.summary}>
        {kind === 'add' ? <PlusIcon size={16} className={styles.plus} /> : null}
        <span className={styles.label}>{label}</span>
        {kind === 'edit' ? <ChevronDownIcon size={16} className={styles.chevron} /> : null}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
