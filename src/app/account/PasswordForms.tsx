'use client';

import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { Confirm } from '@/components/app/Confirm';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { changePassword, deleteAccount, resendVerification } from '@/server/auth/actions';

/** The hidden username tells password managers which account the new password belongs to. */
export function ChangePasswordForm({ email, passwordMin }: { email: string; passwordMin: number }) {
  const { state, pending, fieldError, form, formKey } = useActionForm(changePassword, { focusOnFailure: true });
  return (
    <form key={formKey} {...form} className={styles.stack} noValidate>
      {state?.ok ? <FormStatus>Password changed. Any other devices signed in to this account were signed out.</FormStatus> : null}
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
      <input type="email" name="username" value={email} autoComplete="username" hidden readOnly />
      <Field label="Current password" error={fieldError('currentPassword')}>
        <Input name="currentPassword" type="password" autoComplete="current-password" />
      </Field>
      <Field label="New password" help={`At least ${passwordMin} characters.`} error={fieldError('newPassword')}>
        <Input name="newPassword" type="password" autoComplete="new-password" />
      </Field>
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={pending}>
          {pending ? 'Changing…' : 'Change password'}
        </Button>
      </div>
    </form>
  );
}

/**
 * Deleting the account is a two-step action like every other deletion: a secondary trigger in red
 * words opens the confirmation, which asks for the password and holds the one filled red button.
 */
export function DeleteAccountForm() {
  return (
    <div className={styles.actions}>
      <Confirm
        trigger="Delete account"
        confirmLabel="Delete account and data"
        action={deleteAccount}
        fields={{}}
        inputs={(fieldError) => (
          <Field label="Your password" help="Required to delete the account." error={fieldError('password')}>
            <Input name="password" type="password" autoComplete="current-password" />
          </Field>
        )}
      >
        <p>Delete your account and everything in it? This cannot be undone.</p>
      </Confirm>
    </div>
  );
}

export function ResendVerification({ email }: { email: string }) {
  const { state, pending, form } = useActionForm(resendVerification, { focusOnFailure: true });
  return (
    <form {...form} className={styles.stack}>
      {state?.ok ? <FormStatus>Sent. Open the link in the email to {email}; it expires in 24 hours.</FormStatus> : null}
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={pending}>
          {pending ? 'Sending…' : 'Resend confirmation link'}
        </Button>
      </div>
    </form>
  );
}
