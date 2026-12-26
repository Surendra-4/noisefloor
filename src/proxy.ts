import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, extendSessionCookie } from '@/server/auth/cookie';

const SIGNED_IN_ONLY = /^\/(monitors|account)(\/|$)/;

/**
 * Two jobs on page requests:
 * - Send visitors with no session cookie away from the signed-in area with a real HTTP redirect:
 *   /monitors to the public page about private monitors, everything else to sign in.
 *   The pages still check the session themselves (a cookie can be stale or forged); this only
 *   covers the common case early, because a streamed page can no longer change its status code.
 * - Re-issue the session cookie so a signed-in visitor's cookie does not lapse 30 days after
 *   login. Server Components cannot set cookies, so this is the only place it can happen.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Page loads only. A form post (a Server Action) goes through: the action finds no session and sends
  // the visitor to sign in itself (actionUser). A redirect here would be a 307, which the browser repeats
  // as a POST to /login carrying the form's contents, and whose reply the page cannot read.
  const pageLoad = request.method === 'GET' || request.method === 'HEAD';
  if (pageLoad && SIGNED_IN_ONLY.test(pathname) && !request.cookies.has(SESSION_COOKIE)) {
    // The top bar's Monitors link leads here. A visitor with no session (and a crawler) gets the public
    // page that explains private monitors, which offers Create account and Sign in, not a sign-in form.
    // Deeper paths and the account page still go to sign in and come back afterwards.
    if (pathname === '/monitors') return NextResponse.redirect(new URL('/private-monitors', request.url));
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname + search);
    return NextResponse.redirect(login);
  }
  const response = NextResponse.next();
  extendSessionCookie(request, response);
  return response;
}

export const config = {
  // Pages only. The JSON API, feeds, text files and share images are served with public cache
  // headers, and a Set-Cookie on a publicly cacheable response could hand one visitor's session
  // to another through any shared cache in front of the site. `apple-icon` is a generated PNG served
  // with no file extension, so it is named here. Vercel serves the analytics and Speed Insights scripts
  // under `_vercel/` or under a path of its own choosing that ends in `script.js`; a script is not a
  // page, and no page address ends in `.js`.
  matcher: ['/((?!_next/|_vercel/|api/|fonts/|favicon\\.ico|icon\\.svg|apple-icon|.*opengraph-image|.*\\.(?:xml|txt|md|json|png|svg|ico|js)$).*)'],
};
