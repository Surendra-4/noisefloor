'use client';

import { useEffect, useId, useState, useTransition, type KeyboardEvent } from 'react';
import { Button } from '@/components/Button';
import { Field, FormError, Input } from '@/components/Form';
import { Panel } from '@/components/Panel';
import { addProviderKey } from '@/server/accounts/actions';
import { orConnectionError } from '../connection';
import styles from './MonitorForm.module.css';

export interface FormKey {
  id: string;
  provider: string;
  label: string;
  last4: string;
}

export interface FormProvider {
  id: string;
  label: string;
  keysUrl: string;
  /** What to type as the model name for this provider, with an example. */
  modelHint: string;
}

/**
 * Saves a provider key without leaving the monitor form. It sits inside that form, so it cannot be a
 * <form> of its own: its inputs carry no `name` (they stay out of the monitor's submission) and the
 * button calls the action directly. The action refreshes the page, which brings the new key into the list.
 * The inputs are uncontrolled, so text typed before the page's script is ready stays, and is saved.
 */
export function InlineKeyAdd({
  provider,
  first,
  error,
  onKeyInput,
  onAdded,
  onCancel,
}: {
  provider: FormProvider;
  /** No key exists yet for this provider. */
  first: boolean;
  /** The monitor form's own "choose a key" error, shown here when there is nothing to choose. */
  error?: string;
  /** Typing in the key field, which settles that error. */
  onKeyInput?: () => void;
  onAdded: (keyId: string) => void;
  /** Closes the step without saving; offered when a key already exists to fall back on. */
  onCancel?: () => void;
}) {
  const [problem, setProblem] = useState<{ error: string; fieldErrors?: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const headingId = `k${useId().replace(/:/g, '')}`;
  const keyId = `${headingId}-key`;
  const labelId = `${headingId}-label`;

  // Opened on request (another key), so the person is ready to paste: start in the key field.
  useEffect(() => {
    if (!first) document.getElementById(keyId)?.focus();
  }, [first, keyId]);

  const save = () =>
    startTransition(async () => {
      const [key, label] = [keyId, labelId].map((id) => document.getElementById(id) as HTMLInputElement);
      const data = new FormData();
      data.set('provider', provider.id);
      data.set('key', key.value);
      data.set('label', label.value);
      const result = await orConnectionError(addProviderKey)(null, data);
      if (!result.ok) return setProblem(result);
      setProblem(null);
      key.value = '';
      label.value = '';
      onAdded(result.data.id);
    });

  // Enter would otherwise submit the whole monitor form.
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    save();
  };

  // A problem with the key itself (or the monitor's "add a key first") sits beside the key field;
  // anything else, such as the stored-key limit, is a problem for the whole step.
  const keyError = problem ? problem.fieldErrors?.key : error;
  const stepError = problem && !problem.fieldErrors?.key ? problem.error : undefined;

  return (
    <Panel as="div" className={styles.inlineKey} role="group" aria-labelledby={headingId}>
      <div className={styles.inlineKeyText}>
        <p id={headingId} className="component-title">
          {first ? `Add ${provider.label} key` : `Add another ${provider.label} key`}
        </p>
        <p className={styles.note}>
          {first ? `You have no ${provider.label} key saved yet. ` : null}
          {provider.keysUrl ? (
            <>
              Create one at{' '}
              <a href={provider.keysUrl} target="_blank" rel="noreferrer">
                {new URL(provider.keysUrl).host}
              </a>
              .{' '}
            </>
          ) : null}
          Keys are encrypted before they are stored and used only to run your monitors.
        </p>
      </div>
      {stepError ? <FormError>{stepError}</FormError> : null}
      <div className={styles.pair}>
        <Field label={`${provider.label} API key`} help="After saving, only its last four characters are shown." error={keyError}>
          <Input
            id={keyId}
            type="password"
            onChange={() => {
              // A problem with the key itself goes once the key is edited.
              if (problem?.fieldErrors?.key) setProblem(null);
              onKeyInput?.();
            }}
            // With no key to choose yet, this is where the monitor form's "choose a key" error belongs.
            data-path={first ? 'keyId' : undefined}
            onKeyDown={onEnter}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="Label" required={false} help="To tell your keys apart, e.g. “Production”.">
          <Input id={labelId} onKeyDown={onEnter} maxLength={60} />
        </Field>
      </div>
      <div className={styles.inlineKeyActions}>
        <Button variant="secondary" onClick={save} loading={pending}>
          {pending ? 'Saving key…' : 'Save key'}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}
