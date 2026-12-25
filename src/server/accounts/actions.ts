'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { site } from '@/config/site';
import { actionUser } from '@/server/auth/action-user';
import { sendToChannel } from '@/server/alerts/deliver';
import { OutboundError } from '@/server/net';
import { consumeRateLimit } from '@/server/rate-limit';
import { addChannel as addChannelFor, deleteChannel as deleteChannelFor, getChannel, type ChannelSummary } from './channels';
import { addProviderKey as addKeyFor, deleteProviderKey as deleteKeyFor, type ProviderKeySummary } from './keys';
import { attempt, fail, ok, parseForm, type ActionResult } from './result';

/*
 * Provider-key and alert-channel actions, each (previousState, formData) for `useActionState`.
 * Reads are not actions: server components call `listProviderKeys` / `listChannels` with the user from `requireUser`.
 * Every mutation calls `refresh()` so the page re-renders with the change in the same round trip.
 * A visitor whose session has ended is sent to sign in, back to the page they were on (`actionUser`).
 */

type Prev = ActionResult<unknown> | null;

const label = z.string().trim().max(60, { error: 'Keep the label under 60 characters.' });
const id = z.object({ id: z.string().min(1) });

/** Fields: provider, key, optional label. The key is encrypted at once and never sent back. */
export async function addProviderKey(_prev: Prev, form: FormData): Promise<ActionResult<ProviderKeySummary>> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(
    z.object({
      provider: z.string().min(1, { error: 'Choose a provider.' }),
      key: z
        .string()
        .trim()
        .min(8, { error: 'That does not look like an API key.' })
        .max(500, { error: 'That does not look like an API key.' })
        .regex(/^\S+$/, { error: 'API keys do not contain spaces.' }),
      label: label.default(''),
    }),
    form,
  );
  if (failure) return failure;
  const result = await attempt(() => addKeyFor(getDb(), user.id, data));
  if (result.failure) return result.failure;
  refresh();
  return ok(result.value);
}

/** Field: id. Refused while a monitor uses the key. */
export async function deleteProviderKey(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(id, form);
  if (failure) return failure;
  const result = await attempt(() => deleteKeyFor(getDb(), user.id, data.id));
  if (result.failure) return result.failure;
  refresh();
  return ok();
}

/** Fields: kind ("email" | "slack" | "webhook"); for slack and webhook also url and optional label. */
export async function addChannel(_prev: Prev, form: FormData): Promise<ActionResult<ChannelSummary>> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(
    z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('email') }),
      z.object({
        kind: z.enum(['slack', 'webhook']),
        url: z.string().trim().min(1, { error: 'Enter the URL.' }).max(2000, { error: 'That URL is too long.' }),
        label: label.default(''),
      }),
    ]),
    form,
  );
  if (failure) return failure;
  const result = await attempt(() => addChannelFor(getDb(), user.id, data));
  if (result.failure) return result.failure;
  refresh();
  return ok(result.value);
}

/** Field: id. */
export async function deleteChannel(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(id, form);
  if (failure) return failure;
  const result = await attempt(() => deleteChannelFor(getDb(), user.id, data.id));
  if (result.failure) return result.failure;
  refresh();
  return ok();
}

/** Field: id. Sends a sample alert now and reports what the channel's endpoint said. Not recorded as a delivery. */
export async function sendTestAlert(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(id, form);
  if (failure) return failure;
  const db = getDb();
  // Each test is an outbound request to a user-chosen URL; cap them so the server is not a free request relay.
  if (!(await consumeRateLimit(db, `test-alert:user:${user.id}`, { limit: 10, windowMs: 60 * 60_000 }))) {
    return fail('Too many test alerts. Try again in an hour.');
  }
  const found = await attempt(() => getChannel(db, user.id, data.id));
  if (found.failure) return found.failure;
  try {
    await sendToChannel(
      db,
      found.value,
      {
        title: 'Test alert',
        summary: `This is a test from ${site.name}. Alerts about your monitors will arrive here.`,
        facts: [{ label: 'Channel', value: found.value.label }],
        url: `${site.url}/monitors`,
      },
      null,
    );
  } catch (err) {
    // Only delivery failures are the user's to fix; anything else is a bug and propagates.
    if (err instanceof OutboundError) return fail(`The test alert was not delivered. ${err.message}`);
    throw err;
  }
  return ok();
}
