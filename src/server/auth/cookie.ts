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
 * Re-issues the session cookie with a fresh 30-day lifetime on page navigations. Server Components
 * cannot set cookies, so without this the cookie would lapse 30 days after login even while the
 * database session keeps sliding. The database expiry stays the authority: an extended cookie whose
 * session has expired is simply rejected.
 */
export function extendSessionCookie(request: NextRequest, response: NextResponse): void {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (request.method === 'GET' && token) response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
}
