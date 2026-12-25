'use client';

import { Button } from '@/components/Button';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { sendTestAlert } from '@/server/accounts/actions';
import local from './account.module.css';

/** Sends a sample alert to one channel and shows what its endpoint answered, on a line of its own under the row. */
export function TestAlert({ id, destination }: { id: string; destination: string }) {
  const { state, pending, form } = useActionForm(sendTestAlert, { focusOnFailure: true });
  return (
    <form {...form} className={local.rowForm}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="secondary" loading={pending}>
        {pending ? 'Sending…' : 'Send test alert'}
      </Button>
      {state?.ok ? <FormStatus>Delivered to {destination}. Check that it arrived.</FormStatus> : null}
      {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
    </form>
  );
}
