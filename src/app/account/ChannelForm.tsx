'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Form';
import { FormDisclosure } from '@/components/FormDisclosure';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import styles from '@/components/app/forms.module.css';
import { addChannel } from '@/server/accounts/actions';
import { Choice } from '@/components/app/Choice';
import choices from '@/components/app/choices.module.css';
import { ACCOUNT_FORMS, CancelForm } from './CancelForm';

type Kind = 'email' | 'slack' | 'webhook';

export interface ChannelFormProps {
  email: string;
  /** Why email alerts cannot be added, or null when they can. */
  emailUnavailable: string | null;
  /** Open at first render (no channels yet, and the key form is not the one open). */
  startOpen: boolean;
}

const URL_HELP: Record<Exclude<Kind, 'email'>, string> = {
  slack: 'An incoming-webhook URL from your Slack app; it starts with https://hooks.slack.com/services/.',
  webhook: 'Any public HTTPS endpoint. Each alert is POSTed to it as JSON.',
};

/** "Add channel" as the last row of the channels panel; opens by itself when `startOpen` or when the last submit left a result. */
export function ChannelForm({ email, emailUnavailable, startOpen }: ChannelFormProps) {
  const { state, pending, fieldError, form, formKey, reset } = useActionForm(addChannel, { focusOnFailure: true });
  // Read once, so the refresh that follows a first channel cannot close the form before its result shows.
  const [opensAtFirst] = useState(startOpen);
  const [kind, setKind] = useState<Kind>(emailUnavailable ? 'slack' : 'email');

  const options: Array<{ value: Kind; label: string; help: string; disabled?: boolean }> = [
    { value: 'email', label: 'Email', help: emailUnavailable ?? `To ${email}, your account’s address.`, disabled: emailUnavailable !== null },
    { value: 'slack', label: 'Slack', help: 'A message in the channel your Slack webhook posts to.' },
    { value: 'webhook', label: 'Webhook', help: 'A JSON POST to your own endpoint.' },
  ];

  return (
    <FormDisclosure label="Add channel" group={ACCOUNT_FORMS} open={opensAtFirst || state != null} onClose={reset}>
      <form key={formKey} {...form} className={styles.stack} noValidate>
        {state?.ok ? <FormStatus>Added “{state.data.label}”. Send it a test alert to check it works.</FormStatus> : null}
        {/* A URL problem is reported on the URL field; the form-level line never repeats a field's message. */}
        {state && !state.ok && !Object.values(state.fieldErrors ?? {}).includes(state.error) ? <FormFailure>{state.error}</FormFailure> : null}
        <fieldset className={choices.choices}>
          <legend className={choices.legend}>Send alerts by</legend>
          {options.map((o) => (
            <Choice
              key={o.value}
              name="kind"
              value={o.value}
              checked={kind === o.value}
              onChange={() => setKind(o.value)}
              label={o.label}
              help={o.help}
              disabled={o.disabled}
            />
          ))}
        </fieldset>
        {kind !== 'email' ? (
          <>
            <Field label={kind === 'slack' ? 'Slack webhook URL' : 'Webhook URL'} help={URL_HELP[kind]} error={fieldError('url')}>
              <Input name="url" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://" />
            </Field>
            <Field label="Label" required={false} help="Shown in this list and in each alert, e.g. “#model-alerts”." error={fieldError('label')}>
              <Input name="label" maxLength={60} />
            </Field>
          </>
        ) : null}
        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={pending}>
            {pending ? 'Adding…' : 'Add channel'}
          </Button>
          <CancelForm disabled={pending} />
        </div>
      </form>
    </FormDisclosure>
  );
}
