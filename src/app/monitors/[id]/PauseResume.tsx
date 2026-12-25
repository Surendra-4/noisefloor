'use client';

import { Button } from '@/components/Button';
import { FormFailure } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { setMonitorStatus } from '@/server/monitors/actions';
import styles from './monitor.module.css';

export function PauseResume({ id, paused }: { id: string; paused: boolean }) {
  const { state, pending, form } = useActionForm(setMonitorStatus, { focusOnFailure: true });
  return (
    <form {...form} className={styles.actionForm}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={paused ? 'active' : 'paused'} />
      <Button type="submit" variant="secondary" loading={pending}>
        {paused ? (pending ? 'Resuming…' : 'Resume') : pending ? 'Pausing…' : 'Pause'}
      </Button>
      {/* On its own line under the buttons, like Run now's status, so the buttons never move. */}
      {state && !state.ok ? (
        <div className={styles.actionStatus}>
          <FormFailure>{state.error}</FormFailure>
        </div>
      ) : null}
    </form>
  );
}
