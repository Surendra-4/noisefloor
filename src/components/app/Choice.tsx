import { useId, type ReactNode } from 'react';
import styles from './choices.module.css';

export interface ChoiceProps {
  /** The radio group's field name. */
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  /** One line under the label, announced as the radio's description. */
  help: ReactNode;
  disabled?: boolean;
}

/** A radio as a bordered row. The label alone names it; the help describes it; the whole row is clickable. */
export function Choice({ name, value, checked, onChange, label, help, disabled }: ChoiceProps) {
  const id = useId();
  return (
    <div className={styles.choice} data-disabled={disabled ? '' : undefined}>
      <input type="radio" id={id} name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} aria-describedby={`${id}-help`} />
      <span className={styles.text}>
        <label htmlFor={id} className={styles.choiceLabel}>
          {label}
        </label>
        <span id={`${id}-help`} className={styles.help}>
          {help}
        </span>
      </span>
    </div>
  );
}
