'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { Field, Input, Select } from '@/components/Form';
import { FormDisclosure } from '@/components/FormDisclosure';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { useEarlyEdits } from '@/components/app/useEarlyEdits';
import styles from '@/components/app/forms.module.css';
import { addProviderKey } from '@/server/accounts/actions';
import { ACCOUNT_FORMS, CancelForm } from './CancelForm';

export interface KeyProvider {
  id: string;
  label: string;
  keysUrl: string;
}

/**
 * "Add provider key" as the last row of the keys panel. It opens by itself when `startOpen` (no keys yet)
 * or when the last submit left a result to show, with or without JavaScript.
 */
export function KeyForm({ providers, startOpen }: { providers: KeyProvider[]; startOpen: boolean }) {
  const { state, pending, fieldError, form, formKey, reset } = useActionForm(addProviderKey, { focusOnFailure: true });
  // The starting state is read once: saving the first key turns `startOpen` off in the same round trip that
  // brings the result, and the form must not close on that render.
  const [opensAtFirst] = useState(startOpen);
  const [provider, setProvider] = useState(providers[0]?.id ?? '');
  const early = useEarlyEdits((edits) => setProvider(edits.get('provider') ?? provider));
  const current = providers.find((p) => p.id === provider);

  return (
    <FormDisclosure label="Add provider key" group={ACCOUNT_FORMS} open={opensAtFirst || state != null} onClose={reset}>
      <form key={formKey} id={early.id} {...form} className={styles.stack} noValidate>
        {state?.ok ? (
          <FormStatus>
            Saved “{state.data.label}”, ending in {state.data.last4}.
          </FormStatus>
        ) : null}
        {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
        <Field
          label="Provider"
          help={
            current?.keysUrl ? (
              <>
                {current.label} issues keys at{' '}
                <a href={current.keysUrl} target="_blank" rel="noreferrer">
                  {new URL(current.keysUrl).host}
                </a>
                .
              </>
            ) : current ? (
              'The simulated provider accepts any key of 8 or more characters.'
            ) : undefined
          }
          error={fieldError('provider')}
        >
          <Select name="provider" value={provider} onChange={(e) => setProvider(e.target.value)}>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="API key" error={fieldError('key')}>
          <Input name="key" type="password" autoComplete="off" spellCheck={false} />
        </Field>
        <Field label="Label" required={false} help="To tell keys apart, e.g. “Production”. Defaults to the provider’s name." error={fieldError('label')}>
          <Input name="label" maxLength={60} />
        </Field>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={pending}>
            {pending ? 'Saving…' : 'Save key'}
          </Button>
          <CancelForm disabled={pending} />
        </div>
      </form>
    </FormDisclosure>
  );
}
