'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { Field, Input, Select } from '@/components/Form';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { addProviderKey } from '@/server/accounts/actions';

export interface KeyProvider {
  id: string;
  label: string;
  keysUrl: string;
}

export function KeyForm({ providers }: { providers: KeyProvider[] }) {
  const { state, pending, fieldError, form, formKey } = useActionForm(addProviderKey, { focusOnFailure: true });
  const [provider, setProvider] = useState(providers[0]?.id ?? '');
  const current = providers.find((p) => p.id === provider);

  return (
    <form key={formKey} {...form} className={styles.stack} noValidate>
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
        <Button type="submit" variant="secondary" loading={pending}>
          {pending ? 'Saving…' : 'Save key'}
        </Button>
      </div>
    </form>
  );
}
