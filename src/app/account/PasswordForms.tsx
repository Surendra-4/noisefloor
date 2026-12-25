'use client';

import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { FormDisclosure } from '@/components/FormDisclosure';
import { Confirm } from '@/components/app/Confirm';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { changePassword, deleteAccount, resendVerification } from '@/server/auth/actions';
import { ACCOUNT_FORMS, CancelForm } from './CancelForm';
import local from './account.module.css';

/**
 * "Change password" as the last row of the sign-in panel (id="password", so old /account#password links
 * land on it). It opens by itself when the last submit left a result to show.
 * The hidden username tells password managers which account the new password belongs to.
 */
export function ChangePasswordForm({ email, passwordMin }: { email: string; passwordMin: number }) {
  const { state, pending, fieldError, form, formKey, reset } = useActionForm(changePassword, { focusOnFailure: true });
  return (
    <FormDisclosure kind="edit" label="Change password" id="password" group={ACCOUNT_FORMS} open={state != null} onClose={reset}>
      <form key={formKey} {...form} className={styles.stack} noValidate>
        <p className={styles.note}>Changing it signs you out everywhere else.</p>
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
          <Button type="submit" variant="primary" loading={pending}>
            {pending ? 'Changing…' : 'Change password'}
          </Button>
          <CancelForm disabled={pending} />
        </div>
      </form>
    </FormDisclosure>
  );
}

/**
 * Deleting the account is a two-step action like every other deletion: a secondary trigger in red
 * words opens the confirmation, which asks for the password and holds the one filled red button.
 * It sits at the right of the panel's foot band, so its panel lines up with the trigger's right edge.
 */
export function DeleteAccountForm() {
  return (
    <Confirm
      trigger="Delete account"
      confirmLabel="Delete account and data"
      align="end"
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
  );
}

/** A row action of the sign-in panel: the button beside the address, its result on a line of its own. */
export function ResendVerification({ email }: { email: string }) {
  const { state, pending, form } = useActionForm(resendVerification, { focusOnFailure: true });
  return (
    <form {...form} className={local.rowForm}>
      <Button type="submit" variant="secondary" loading={pending}>
        {pending ? 'Sending…' : 'Resend confirmation link'}
      </Button>
      {state?.ok ? <FormStatus>Sent. Open the link in the email to {email}; it expires in 24 hours.</FormStatus> : null}
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
    </form>
  );
}
