'use client';

import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { FormFailure } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { verifyEmail } from '@/server/auth/actions';

/**
 * Spends the emailed token together with the account's password; the action signs in and redirects.
 * The password means a link someone else triggered cannot drop the visitor into that person's account.
 */
export function VerifyEmailForm({ token }: { token: string }) {
  const { state, pending, fieldError, form } = useActionForm(verifyEmail, { focusOnFailure: true });

  return (
    <form {...form} className={styles.stack} noValidate>
      {/* The server's message already says what to do; the page footer links to sign-in and password reset. */}
      {state && !state.ok && !fieldError('password') ? <FormFailure>{fieldError('token') ?? state.error}</FormFailure> : null}
      <input type="hidden" name="token" value={token} />
      <p className={styles.note}>Enter the password you chose when you signed up. Confirming lets this installation send alerts and password-reset links to your address.</p>
      <Field label="Password" error={fieldError('password')}>
        <Input name="password" type="password" autoComplete="current-password" />
      </Field>
      <Button type="submit" loading={pending} className={styles.submit}>
        {pending ? 'Confirming…' : 'Confirm email'}
      </Button>
    </form>
  );
}
