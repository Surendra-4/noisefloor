import type { ActionResult } from '@/server/accounts/result';

export type FormAction<T> = (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>;

/** The browser had no connection when the form was sent, so nothing left it. */
const OFFLINE = 'You are offline, so this did not reach the site and nothing was saved. Reconnect, then try again.';
/** The request may have arrived and only its answer been lost, so the message cannot promise that nothing was saved. */
const DROPPED = 'The connection failed before the site answered, so this may not have been saved. Check your connection, then try again.';

/**
 * The server action, answering a lost connection with a failed result the form can show. Left alone, the
 * failed request is thrown while rendering, and the error page replaces the form with everything typed in it.
 */
export function orConnectionError<T>(action: FormAction<T>): FormAction<T> {
  return async (prev, form) => {
    // Asked before sending: a connection lost while waiting says nothing about whether the request arrived.
    const offline = navigator.onLine === false;
    try {
      return await action(prev, form);
    } catch (error) {
      // `fetch` rejects with a TypeError when the network fails. Anything else is a redirect, which Next.js
      // throws to the router, or a fault on the site, which the error page reports.
      if (!(error instanceof TypeError)) throw error;
      return { ok: false, error: offline ? OFFLINE : DROPPED };
    }
  };
}

/** True for a failure that is about the connection and not about what was sent. */
export const isConnectionError = (error: string) => error === OFFLINE || error === DROPPED;
