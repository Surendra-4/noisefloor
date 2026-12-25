'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { FormError } from '@/components/Form';
import { Callout } from '@/components/Callout';
import { FormFailure } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { formatPercent, formatPlural } from '@/components/format';
import { runMonitorNow } from '@/server/monitors/actions';
import styles from './monitor.module.css';

/**
 * Runs the monitor inline: the page's one primary button (Pause and Resume are secondary, Edit is
 * quiet). The action only answers when the run is over (up to about four minutes), so while it works
 * the button is disabled and an elapsed-time counter shows it is alive; there is no per-request
 * progress to report, and none is pretended. The status takes a line of its own under the page's
 * buttons, in room the header keeps for it, so nothing beside it moves.
 */
export function RunNow({ id, requests }: { id: string; requests: number }) {
  const { state, pending, form } = useActionForm(runMonitorNow, { focusOnFailure: true });
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const outcome = state?.ok ? state.data : null;

  return (
    <form
      {...form}
      onSubmit={(event) => {
        setStartedAt(Date.now());
        setNow(Date.now());
        form.onSubmit(event);
      }}
      className={styles.actionForm}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="primary" loading={pending}>
        {pending ? 'Running…' : 'Run now'}
      </Button>
      <div aria-live="polite" className={styles.actionStatus}>
        {pending ? (
          <Callout variant="notice" size="sm" word="Running" as="div">
            <p>
              Sending {formatPlural(requests, 'request')} on your key. This can take up to 4 minutes; keep this page open.{' '}
              <span className={styles.elapsed} aria-hidden="true">
                {formatElapsed(elapsed)} so far.
              </span>
            </p>
          </Callout>
        ) : outcome?.status === 'complete' ? (
          <Callout variant="ok" size="sm" word="Done" as="div">
            <p>
              Run finished: {formatPercent(outcome.passRate)} of valid samples passed.
              {outcome.events.length > 0 ? ' It raised a flag; see the events below.' : ''}
            </p>
          </Callout>
        ) : outcome?.status === 'failed' ? (
          <FormError>Run failed. {outcome.error}</FormError>
        ) : null}
      </div>
      {/* A refused run (none took place): focus moves to the message, which announces it once, so it sits
          outside the live region above; that region is empty (and hidden) meanwhile, so this takes its line. */}
      {!pending && state && !state.ok ? (
        <div className={styles.actionStatus}>
          <FormFailure>{state.error}</FormFailure>
        </div>
      ) : null}
    </form>
  );
}

const formatElapsed = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
