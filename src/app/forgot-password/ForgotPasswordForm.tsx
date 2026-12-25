'use client';

import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { requestPasswordReset } from '@/server/auth/actions';

export function ForgotPasswordForm() {
  const { state, pending, fieldError, form, formKey } = useActionForm(requestPasswordReset, { focusOnFailure: true });

  return (
    <form key={formKey} {...form} className={styles.stack} noValidate>
      {state?.ok ? (
        <FormStatus>
          If that address has an account, a link to choose a new password is on its way. It works once and expires in 1 hour.
          Nothing after a few minutes? Check your spam folder, then try again.
        </FormStatus>
      ) : null}
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
      <Field label="Email" help="The address you signed up with. We will email it a link to choose a new password." error={fieldError('email')}>
        <Input name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} />
      </Field>
      <Button type="submit" loading={pending} className={styles.submit}>
        {pending ? 'Sending…' : 'Send reset link'}
      </Button>
    </form>
  );
}
