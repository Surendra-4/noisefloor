import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentUser, safeNext } from './current-user';
import type { SessionUser } from './session';

/**
 * The query the sign-in page gets when a signed-in action found the session gone (signed out in another
 * tab, signed out everywhere by a password change, expired). The page can say why the visitor is there.
 */
export const SESSION_ENDED_QUERY = { name: 'session', value: 'ended' } as const;

/** What the sign-in page says for SESSION_ENDED_QUERY. The action stopped before changing anything. */
export const SESSION_ENDED_NOTICE = 'You were signed out, so that change was not saved. Sign in to go back to the page you were on.';

/**
 * The sign-in URL for a visitor whose session ended mid-form: `next` is the page the form was on, read
 * from the Referer only when it names this host, and only as a path through `safeNext` (never another
 * site); failing that, `fallback`.
 */
export function signInAgainPath(referer: string | null, host: string | null, fallback: string): string {
  let next: string | null = null;
  if (referer && host) {
    try {
      const from = new URL(referer);
      if (from.host === host) next = safeNext(from.pathname + from.search);
    } catch {
      // Not a URL: use the fallback.
    }
  }
  next ??= safeNext(fallback);
  const query = new URLSearchParams(next ? { next } : {});
  query.set(SESSION_ENDED_QUERY.name, SESSION_ENDED_QUERY.value);
  return `/login?${query}`;
}

/**
 * The signed-in user for a server action. Without a live session the action stops here: it redirects to
 * sign in, back to the page the form was on. With JavaScript that is a client navigation; a form posted
 * without JavaScript gets a 303, so nothing typed is posted anywhere else. `fallback` is the page to
 * return to when the browser sent no usable Referer.
 */
export async function actionUser(fallback: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (user) return user;
  const request = await headers();
  const host = request.get('x-forwarded-host')?.split(',')[0].trim() || request.get('host');
  redirect(signInAgainPath(request.get('referer'), host, fallback));
}
