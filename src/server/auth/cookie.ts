import type { NextRequest, NextResponse } from 'next/server';

// No `server-only` import and no database here: this file is also loaded by `src/proxy.ts`.

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const secure = process.env.NODE_ENV === 'production';

/** The `__Host-` prefix (HTTPS only) stops a subdomain from planting a session cookie on us. */
export const SESSION_COOKIE = secure ? '__Host-session' : 'session';

export const sessionCookieOptions = {
  httpOnly: true,
  secure,
  sameSite: 'lax',
  path: '/',
  maxAge: SESSION_TTL_MS / 1000,
} as const;

/**
 * For removing the cookie: set it empty with these. `cookies().delete(name)` sends no `Secure`
 * attribute, and a browser ignores any `Set-Cookie` for a `__Host-` name without it, so the delete
 * would be dropped and the cookie would stay.
 */
export const expiredSessionCookieOptions = { ...sessionCookieOptions, maxAge: 0 } as const;

/**
 * Re-issues the session cookie with a fresh 30-day lifetime on full page loads. Server Components
 * cannot set cookies, so without this the cookie would lapse 30 days after login even while the
 * database session keeps sliding. The database expiry stays the authority: an extended cookie whose
 * session has expired is simply rejected.
 *
 * Full page loads only (`Sec-Fetch-Dest: document`; every visit starts with one). The router's own
 * requests, prefetches included, are left alone: one still in flight when the visitor signs out would
 * otherwise answer after the sign-out and put the removed cookie back. The proxy cannot tell those
 * apart by their router headers, which Next.js strips here. A browser that sends no `Sec-Fetch-Dest`
 * at all gets the cookie re-issued on every GET, as before.
 */
export function extendSessionCookie(request: NextRequest, response: NextResponse): void {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (request.method !== 'GET' || !token) return;
  const destination = request.headers.get('sec-fetch-dest');
  if (destination !== null && destination !== 'document') return;
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
}
