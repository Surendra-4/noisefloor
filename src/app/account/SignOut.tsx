'use client';

import { Button } from '@/components/Button';
import { FormFailure } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { logOut } from '@/server/auth/actions';
import styles from './account.module.css';

/**
 * Sign out, in the page header. It goes through useActionForm so that a lost connection is answered
 * under the button: sent as a bare form action, the failed request put the error page in the account's place.
 */
export function SignOut() {
  const { state, pending, form } = useActionForm(logOut, { focusOnFailure: true });
  return (
    <form {...form} className={styles.signOut}>
      <Button type="submit" variant="secondary" loading={pending}>
        {pending ? 'Signing out…' : 'Sign out'}
      </Button>
      {state && !state.ok ? (
        <div className={styles.signOutStatus}>
          <FormFailure>{state.error}</FormFailure>
        </div>
      ) : null}
    </form>
  );
}
