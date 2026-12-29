'use client';

import type { ReactNode } from 'react';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { formatDay } from '@/components/format';
import { AlertIcon, CodeIcon, HashIcon, MailIcon } from '@/components/icons';
import { Item, ItemMeta } from '@/components/ItemList';
import { Confirm } from '@/components/app/Confirm';
import { FormFailure, FormStatus } from '@/components/app/FormStatus';
import { useActionForm } from '@/components/app/useActionForm';
import { deleteChannel, sendTestAlert } from '@/server/accounts/actions';
import type { DeliveryFailure } from '@/server/alerts/failures';
import { resendVerification } from '@/server/auth/actions';

const CHANNEL_KINDS = { email: 'Email', slack: 'Slack', webhook: 'Webhook' } as const;
const CHANNEL_ICONS = { email: MailIcon, slack: HashIcon, webhook: CodeIcon } as const;

export interface ChannelItemProps {
  id: string;
  kind: keyof typeof CHANNEL_KINDS;
  label: string;
  destination: string;
  /** Set when the newest alert sent to this channel did not arrive. Test alerts are not recorded. */
  lastFailure?: DeliveryFailure;
}

/**
 * One alert channel: its kind, where it sends, and its two actions. "Send test alert" posts through a
 * form that sits in the row's result line (the button names it with `form`), so what the endpoint answered
 * appears under the row and the buttons never move. An open Delete confirmation floats over the rows below.
 */
export function ChannelItem({ id, kind, label, destination, lastFailure }: ChannelItemProps) {
  const { state, pending, form } = useActionForm(sendTestAlert, { focusOnFailure: true });
  const KindIcon = CHANNEL_ICONS[kind];
  const formId = `test-alert-${id}`;
  return (
    <Item
      icon={<KindIcon />}
      title={label}
      tag={
        lastFailure ? (
          <Badge tone="changed" icon={<AlertIcon size={12} />}>
            Delivery failed
          </Badge>
        ) : undefined
      }
      actions={
        <>
          <Button type="submit" form={formId} variant="secondary" loading={pending}>
            {pending ? 'Sending…' : 'Send test alert'}
          </Button>
          <Confirm
            trigger="Delete"
            triggerLabel={`Delete ${label}`}
            align="end"
            confirmLabel="Delete channel"
            action={deleteChannel}
            fields={{ id }}
          >
            <p>Delete “{label}”? Alerts stop going there at once.</p>
          </Confirm>
        </>
      }
      result={
        <form id={formId} {...form}>
          <input type="hidden" name="id" value={id} />
          {state?.ok ? <FormStatus>Delivered to {destination}. Check that it arrived.</FormStatus> : null}
          {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
        </form>
      }
    >
      <ItemMeta>
        {CHANNEL_KINDS[kind]} · {destination}
      </ItemMeta>
      {lastFailure ? (
        <ItemMeta help>
          The last alert from a monitor did not arrive here ({formatDay(lastFailure.at, { time: true })}). {lastFailure.reason} This note
          stays until an alert from a monitor arrives; a test alert does not clear it.
        </ItemMeta>
      ) : null}
    </Item>
  );
}

export interface EmailItemProps {
  email: string;
  /** The address as shown (the page breaks it after the @ so a long one wraps cleanly). */
  title: ReactNode;
  /** The Confirmed or Not confirmed badge. */
  tag: ReactNode;
  /** What this state means for the visitor, in one or two sentences. */
  note: string;
  /** Offer "Resend confirmation link": email is set up and the address is not confirmed yet. */
  canResend: boolean;
}

/** The sign-in address, its confirmation state, and the resend action with its answer under the row. */
export function EmailItem({ email, title, tag, note, canResend }: EmailItemProps) {
  const { state, pending, form } = useActionForm(resendVerification, { focusOnFailure: true });
  const formId = 'resend-verification';
  return (
    <Item
      id="email"
      icon={<MailIcon />}
      title={title}
      tag={tag}
      actions={
        canResend ? (
          <Button type="submit" form={formId} variant="secondary" loading={pending}>
            {pending ? 'Sending…' : 'Resend confirmation link'}
          </Button>
        ) : undefined
      }
      result={
        canResend ? (
          <form id={formId} {...form}>
            {state?.ok ? <FormStatus>Sent. Open the link in the email to {email}; it expires in 24 hours.</FormStatus> : null}
            {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
          </form>
        ) : undefined
      }
    >
      <ItemMeta help>{note}</ItemMeta>
    </Item>
  );
}
