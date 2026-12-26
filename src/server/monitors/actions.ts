'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { attempt, fail, ok, parseForm, type ActionResult } from '@/server/accounts/result';
import { actionUser } from '@/server/auth/action-user';
import { createMonitorComplete } from './complete';
import { monitorInputSchema, type MonitorInput } from './input';
import { runMonitorNow as runNow, type RunOutcome } from './run';
import {
  createMonitor as create,
  deleteMonitor as remove,
  resetBaseline as reset,
  setMonitorStatus as setStatus,
  updateMonitor as update,
} from './service';

/*
 * Monitor actions, each (previousState, formData) for `useActionState`. Each needs a signed-in user; a
 * visitor whose session has ended is sent to sign in, back to the page they were on (`actionUser`).
 *
 * Create and update take the monitor's fields as form fields — name, provider, apiModel, keyId,
 * system (optional), maxOutputTokens, samplesPerPrompt, schedule ("hourly" | "daily" | "manual"),
 * sensitivity ("low" | "medium" | "high") — plus `prompts`, a JSON array in display order:
 *
 *   [{ "id"?: string, "name": string, "prompt": string, "checks": Check[] }]
 *
 * where `id` is the existing prompt's id when editing (omit it for a new prompt) and `Check` is
 * from src/core/suite/checks.ts. Field errors are keyed by path: top-level fields by name, prompt
 * fields as "prompts.<index>.<field>", checks as "prompts.<index>.checks.<index>.<field>".
 *
 * The page that calls `runMonitorNow` must set `export const maxDuration = 300`: a run sends for
 * at most `monitorRunConfig.deadlineMs` (240 s), then grades, stores and delivers alerts (10 s timeout each, in parallel).
 */

type Prev = ActionResult<unknown> | null;

const idField = z.object({ id: z.string().min(1) });

function parseMonitor(form: FormData): { data: MonitorInput; failure?: never } | { data?: never; failure: ReturnType<typeof fail> } {
  const fields: Record<string, unknown> = Object.fromEntries(form);
  let parsed: ReturnType<typeof monitorInputSchema.safeParse>;
  try {
    fields.prompts = JSON.parse(String(fields.prompts ?? ''));
    parsed = monitorInputSchema.safeParse(fields);
  } catch (err) {
    // SyntaxError: not JSON. RangeError: nested so deep that validating it overflows the stack. Anything else is a bug.
    if (!(err instanceof SyntaxError || err instanceof RangeError)) throw err;
    return { failure: fail('Check the highlighted fields.', { prompts: 'The prompts could not be read. Reload the page and try again.' }) };
  }
  if (parsed.success) return { data: parsed.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) fieldErrors[issue.path.join('.')] ??= issue.message;
  return { failure: fail('Check the highlighted fields.', fieldErrors) };
}

/** Monitor fields as above. Redirects to the new monitor's page. */
export async function createMonitor(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/monitors');
  const { data, failure } = parseMonitor(form);
  if (failure) return failure;
  const result = await attempt(() => create(getDb(), user.id, data));
  if (result.failure) return result.failure;
  redirect(`/monitors/${result.value.id}`);
}

/** Field `id` plus the monitor fields as above. */
export async function updateMonitor(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/monitors');
  const target = parseForm(idField, form);
  if (target.failure) return target.failure;
  const { data, failure } = parseMonitor(form);
  if (failure) return failure;
  const result = await attempt(() => update(getDb(), user.id, target.data.id, data));
  if (result.failure) return result.failure;
  refresh();
  return ok();
}

/** Field `id`. Deletes the monitor with its runs, samples and events, then redirects to /monitors. */
export async function deleteMonitor(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/monitors');
  const { data, failure } = parseForm(idField, form);
  if (failure) return failure;
  const result = await attempt(() => remove(getDb(), user.id, data.id));
  if (result.failure) return result.failure;
  redirect('/monitors');
}

/** Fields `id` and `status` ("active" to resume, "paused" to pause). */
export async function setMonitorStatus(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/monitors');
  const { data, failure } = parseForm(idField.extend({ status: z.enum(['active', 'paused']) }), form);
  if (failure) return failure;
  const result = await attempt(() => setStatus(getDb(), user.id, data.id, data.status));
  if (result.failure) return result.failure;
  refresh();
  return ok();
}

/** Field `id`. Later runs are compared only with runs from now on. */
export async function resetBaseline(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/monitors');
  const { data, failure } = parseForm(idField, form);
  if (failure) return failure;
  const result = await attempt(() => reset(getDb(), user.id, data.id));
  if (result.failure) return result.failure;
  refresh();
  return ok();
}

/** Field `id`. Runs the monitor now and returns when it has finished; a failed run is still `ok: true` with `status: "failed"`. */
export async function runMonitorNow(_prev: Prev, form: FormData): Promise<ActionResult<RunOutcome>> {
  const user = await actionUser('/monitors');
  const { data, failure } = parseForm(idField, form);
  if (failure) return failure;
  const now = () => new Date();
  const result = await attempt(() => runNow(getDb(), user.id, data.id, { complete: createMonitorComplete(now), now }));
  if (result.failure) return result.failure;
  refresh();
  return ok(result.value);
}
