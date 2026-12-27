'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { attempt, ok, parseForm, type ActionResult } from '@/server/accounts/result';
import { clientIp } from '@/server/rate-limit';
import { SESSION_COOKIE } from './cookie';
import { actionUser } from './action-user';
import { clearSessionCookie, safeNext, setSessionCookie } from './current-user';
import * as flows from './flows';
import { PASSWORD_MAX, PASSWORD_MIN } from './password';
import { deleteSession } from './session';

/*
 * Auth server actions. Each takes (previousState, formData) for `useActionState`.
 * CSRF: Next.js rejects a Server Action POST whose Origin host differs from Host / X-Forwarded-Host
 * (guides/server-actions.md, "Security"); together with SameSite=Lax cookies that is the CSRF defence.
 * The signed-in ones (resend, change password, delete account) send a visitor whose session has ended
 * to sign in, back to the page they were on (`actionUser`).
 */

const AFTER_LOGIN = '/monitors';

const email = z.string().trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address.' }).max(254));
const password = z
  .string()
  .min(PASSWORD_MIN, { error: `Use at least ${PASSWORD_MIN} characters.` })
  .max(PASSWORD_MAX, { error: `Use at most ${PASSWORD_MAX} characters.` });
const token = z.string().min(1, { error: 'This link is missing its token.' });
const credentials = z.object({ email, password });

type Prev = ActionResult<unknown> | null;

const ip = async () => clientIp(await headers());

/** Fields: email, password, optional next. Redirects to `next` (or /monitors) when signed in straight away. */
export async function signUp(_prev: Prev, form: FormData): Promise<ActionResult<{ checkEmail: string }>> {
  const { data, failure } = parseForm(credentials, form);
  if (failure) return failure;
  const result = await attempt(async () => flows.signUp(getDb(), data, await ip()));
  if (result.failure) return result.failure;
  if (result.value.kind === 'check-email') return ok({ checkEmail: result.value.email });
  await setSessionCookie(result.value.session);
  redirect(safeNext(form.get('next')) ?? AFTER_LOGIN);
}

/** Fields: email, password, optional next. Redirects on success. */
export async function logIn(_prev: Prev, form: FormData): Promise<ActionResult> {
  // Length rules are not applied here, so a password set under older rules still works and the error stays generic.
  const { data, failure } = parseForm(z.object({ email, password: z.string().min(1, { error: 'Enter your password.' }) }), form);
  if (failure) return failure;
  const result = await attempt(async () => flows.logIn(getDb(), data, await ip()));
  if (result.failure) return result.failure;
  await setSessionCookie(result.value);
  redirect(safeNext(form.get('next')) ?? AFTER_LOGIN);
}

/** No fields, so it names no parameters; forms still send it (previousState, formData). Redirects to the home page. */
export async function logOut(): Promise<ActionResult> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (value) await deleteSession(getDb(), value);
  await clearSessionCookie();
  redirect('/');
}

/** Field: email. Succeeds with the same message whether or not the address has an account. */
export async function requestPasswordReset(_prev: Prev, form: FormData): Promise<ActionResult> {
  const { data, failure } = parseForm(z.object({ email }), form);
  if (failure) return failure;
  // `after` sends the email once the response is out, so a real account answers no slower than an unknown one.
  const result = await attempt(async () => flows.requestPasswordReset(getDb(), data.email, await ip(), after));
  return result.failure ?? ok();
}

/** Fields: token, password. Signs out every session, signs in here and redirects. */
export async function resetPassword(_prev: Prev, form: FormData): Promise<ActionResult> {
  const { data, failure } = parseForm(z.object({ token, password }), form);
  if (failure) return failure;
  const result = await attempt(() => flows.resetPassword(getDb(), data.token, data.password));
  if (result.failure) return result.failure;
  await setSessionCookie(result.value);
  redirect(AFTER_LOGIN);
}

/**
 * Fields: token, password (the account's). Submit it from the page the email links to, not on page
 * load: mail scanners fetch links, and a GET that consumed the token would burn it before the user
 * clicks. Signs out every other session, signs in here and redirects.
 */
export async function verifyEmail(_prev: Prev, form: FormData): Promise<ActionResult> {
  const { data, failure } = parseForm(z.object({ token, password: z.string().min(1, { error: 'Enter your password.' }) }), form);
  if (failure) return failure;
  const result = await attempt(() => flows.verifyEmail(getDb(), data.token, data.password));
  if (result.failure) return result.failure;
  await setSessionCookie(result.value);
  redirect(AFTER_LOGIN);
}

/** No fields. Requires a signed-in, unconfirmed user. */
export async function resendVerification(): Promise<ActionResult> {
  const user = await actionUser('/account');
  const result = await attempt(() => flows.resendVerification(getDb(), user));
  return result.failure ?? ok();
}

/** Fields: currentPassword, newPassword. Signs out other sessions; this one stays signed in. */
export async function changePassword(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(z.object({ currentPassword: z.string().min(1, { error: 'Enter your current password.' }), newPassword: password }), form);
  if (failure) return failure;
  const result = await attempt(() => flows.changePassword(getDb(), user.id, data.currentPassword, data.newPassword));
  if (result.failure) return result.failure;
  await setSessionCookie(result.value);
  return ok();
}

/** Field: password. Deletes the account and everything in it, then redirects to the home page. */
export async function deleteAccount(_prev: Prev, form: FormData): Promise<ActionResult> {
  const user = await actionUser('/account');
  const { data, failure } = parseForm(z.object({ password: z.string().min(1, { error: 'Enter your password.' }) }), form);
  if (failure) return failure;
  const result = await attempt(() => flows.deleteAccount(getDb(), user.id, data.password));
  if (result.failure) return result.failure;
  await clearSessionCookie();
  redirect('/');
}
