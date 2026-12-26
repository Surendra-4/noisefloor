'use client';

import Link from 'next/link';
import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { isConnectionError } from '@/components/app/connection';
import { FormFailure } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { resetPassword } from '@/server/auth/actions';

/** Submits the emailed token with the new password; the action signs in and redirects. */
export function ResetPasswordForm({ token, passwordMin }: { token: string; passwordMin: number }) {
  const { state, pending, fieldError, form } = useActionForm(resetPassword, { focusOnFailure: true });
  // Anything but a password rule or a lost connection means the link itself is bad, and only a new one helps.
  const badLink = state && !state.ok && !fieldError('password') && !isConnectionError(state.error);

  return (
    <form {...form} className={styles.stack} noValidate>
      {state && !state.ok ? (
        <FormFailure>
          {fieldError('token') ?? state.error} {badLink ? <Link href="/forgot-password">Request a new link</Link> : null}
        </FormFailure>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        help={`At least ${passwordMin} characters. Saving signs you out on every other device.`}
        error={fieldError('password')}
      >
        <Input name="password" type="password" autoComplete="new-password" />
      </Field>
      <Button type="submit" loading={pending} className={styles.submit}>
        {pending ? 'Saving…' : 'Save new password'}
      </Button>
    </form>
  );
}
