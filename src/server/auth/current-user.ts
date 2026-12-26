import 'server-only';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '@/db/client';
import { SESSION_COOKIE, expiredSessionCookieOptions, sessionCookieOptions } from './cookie';
import { validateSession, type NewSession, type SessionUser } from './session';

/** The signed-in user, or null. Reads the cookie, so with Cache Components call it inside a `<Suspense>` boundary. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Validation compares the session's expiry with the clock; `io()` marks that read as request-time for Cache Components.
  await io();
  return validateSession(getDb(), token);
});

/** The signed-in user; otherwise redirects to `/login?next=<next>`. Pass the current path as `next`. */
export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (user) return user;
  const target = safeNext(next);
  redirect(target ? `/login?next=${encodeURIComponent(target)}` : '/login');
}

const isSitePath = (path: string) => path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');

/**
 * The normalised path if `value` is a path on this site, else null, so `next` cannot become an open
 * redirect. Both the input and the normalised result are checked: dot segments can collapse a
 * harmless-looking input (`/.//evil.com`, `/%2e//evil.com`) into the protocol-relative `//evil.com`.
 */
export function safeNext(value: unknown): string | null {
  if (typeof value !== 'string' || !isSitePath(value) || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const base = 'https://same.invalid';
  const url = new URL(value, base);
  const path = url.pathname + url.search + url.hash;
  return url.origin === base && isSitePath(path) ? path : null;
}

/** Only callable from server actions and route handlers. */
export async function setSessionCookie({ token }: NewSession): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

/** Removes the session cookie from the browser. Only callable from server actions and route handlers. */
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', expiredSessionCookieOptions);
}
