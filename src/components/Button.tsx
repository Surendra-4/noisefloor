import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import styles from './Button.module.css';

/** What every button shares, whether it is a <button> or a link. */
interface ButtonLook {
  /** primary: the one main action (blue fill). secondary: white with a grey border. quiet: a link-coloured text button. destructive: red fill. */
  variant?: 'primary' | 'secondary' | 'quiet' | 'destructive';
  /** lg is reserved for a section's one main action. */
  size?: 'md' | 'lg';
  /** Leading or trailing icon from ./icons. */
  icon?: ReactNode;
  iconPosition?: 'start' | 'end';
}

export type ButtonProps = ButtonLook &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    /** Shows a working state and blocks clicks; keep the label (e.g. "Saving…"). */
    loading?: boolean;
  };

/** A real <button>. Defaults to type="button"; pass type="submit" in forms. */
export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'end',
  loading = false,
  disabled,
  type = 'button',
  children,
  className,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(styles.button, className)}
      data-variant={variant}
      data-size={size}
      data-loading={loading ? '' : undefined}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Working /> : iconPosition === 'start' ? icon : null}
      <span>{children}</span>
      {!loading && iconPosition === 'end' ? icon : null}
    </button>
  );
}

export type LinkButtonProps = ButtonLook & ComponentProps<typeof Link>;

/** A link styled as a button, for navigation that reads as an action. */
export function LinkButton({
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'end',
  children,
  className,
  ...rest
}: LinkButtonProps) {
  return (
    <Link className={cx(styles.button, className)} data-variant={variant} data-size={size} {...rest}>
      {iconPosition === 'start' ? icon : null}
      <span>{children}</span>
      {iconPosition === 'end' ? icon : null}
    </Link>
  );
}

/** The working indicator: an open ring that turns (still under reduced motion). */
function Working() {
  return (
    <svg className={styles.working} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="28 10" />
    </svg>
  );
}

function cx(...names: Array<string | undefined>) {
  return names.filter(Boolean).join(' ');
}
