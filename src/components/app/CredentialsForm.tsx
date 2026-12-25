'use client';

import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { logIn, signUp } from '@/server/auth/actions';
import { FormFailure, FormStatus } from './FormStatus';
import { useActionForm } from './useActionForm';
import styles from './forms.module.css';

export interface CredentialsFormProps {
  mode: 'login' | 'signup';
  /** Validated path to land on after signing in. */
  next?: string | null;
  /** Shown as the password rule on sign-up. */
  passwordMin: number;
}

/** Email and password, for signing in or creating an account. Both actions redirect on success. */
export function CredentialsForm({ mode, next, passwordMin }: CredentialsFormProps) {
  const { state, pending, fieldError, form } = useActionForm<{ checkEmail: string } | undefined>(mode === 'login' ? logIn : signUp, {
    focusOnFailure: true,
  });

  // With email configured, sign-up answers "check your inbox" instead of signing in.
  if (state?.ok && state.data?.checkEmail) {
    return (
      <FormStatus>
        Check your inbox at {state.data.checkEmail}. Open the link in the email and enter your password to confirm your
        address and sign in. It works once and expires in 24 hours.
      </FormStatus>
    );
  }

  return (
    <form {...form} className={styles.stack} noValidate>
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Email" error={fieldError('email')}>
        <Input name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} />
      </Field>
      <Field
        label="Password"
        help={mode === 'signup' ? `At least ${passwordMin} characters. A long passphrase is easiest.` : undefined}
        error={fieldError('password')}
      >
        <Input name="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
      </Field>
      <Button type="submit" loading={pending} className={styles.submit}>
        {mode === 'signup' ? (pending ? 'Creating account…' : 'Create account') : pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
