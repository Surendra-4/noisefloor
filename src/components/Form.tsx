/**
 * Form controls in standard web shapes, in the site's type and palette.
 * Wrap a control in <Field> to get its label, help and error wired up:
 *
 *   <Field label="Prompt" help="Up to 8,000 characters." error={errors.prompt}>
 *     <Textarea name="prompt" rows={6} />
 *   </Field>
 */
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertIcon, ChevronDownIcon } from './icons';
import { Callout } from './Callout';
import styles from './Form.module.css';

interface ControlWiring {
  id?: string;
  required?: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export interface FieldProps {
  label: ReactNode;
  /** One control: <Input>, <Textarea> or <Select>. It receives id, aria-describedby and aria-invalid. */
  children: ReactElement<ControlWiring>;
  /** Plain guidance under the label. */
  help?: ReactNode;
  /** Names the problem and the fix; turns the control red. */
  error?: ReactNode;
  /** Adds "(optional)" to the label when false; required fields carry no marker. */
  required?: boolean;
}

/** Label + control + help + inline error, stacked. */
export function Field({ label, children, help, error, required = true }: FieldProps) {
  const autoId = useId();
  const controlId = children.props.id ?? `f${autoId.replace(/:/g, '')}`;
  const helpId = help ? `${controlId}-help` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const control = Children.only(children);
  const describedBy = [helpId, errorId, control.props['aria-describedby']].filter(Boolean).join(' ') || undefined;

  return (
    <div className={styles.field} data-invalid={error ? '' : undefined}>
      <label className={styles.label} htmlFor={controlId}>
        {label}
        {required ? null : <span className={styles.optional}> (optional)</span>}
      </label>
      {help ? (
        <p className={styles.help} id={helpId}>
          {help}
        </p>
      ) : null}
      {isValidElement(control)
        ? cloneElement(control, {
            id: controlId,
            required: control.props.required ?? required,
            'aria-describedby': describedBy,
            'aria-invalid': error ? true : undefined,
          })
        : control}
      {error ? (
        <p className={styles.error} id={errorId}>
          <AlertIcon size={16} />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Single-line text input. Use `type` for email, password, url, number. */
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(styles.control, className)} {...props} />;
}

/** Multi-line text. Monospace is opt-in with `data`, for prompts and JSON. */
export function Textarea({ className, data, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { data?: boolean }) {
  return <textarea className={cx(styles.control, styles.textarea, className)} data-mono={data ? '' : undefined} {...props} />;
}

/** Native select with the site's chevron. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={styles.selectWrap}>
      <select className={cx(styles.control, styles.select, className)} {...props}>
        {children}
      </select>
      <ChevronDownIcon className={styles.chevron} size={16} />
    </span>
  );
}

/** A form-level error summary (e.g. a failed submit), placed above the fields: a small changed callout. */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <Callout variant="changed" size="sm" word="Error" as="div" role="alert">
      <div>{children}</div>
    </Callout>
  );
}

function cx(...names: Array<string | undefined>) {
  return names.filter(Boolean).join(' ');
}
