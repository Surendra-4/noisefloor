/** The browser's two "do not track me" settings; `navigator` satisfies this. */
export interface PrivacySignals {
  doNotTrack?: string | null;
  /** Global Privacy Control (https://w3c.github.io/gpc/); not in TypeScript's DOM types yet. */
  globalPrivacyControl?: boolean;
}

/**
 * Pages never reported: the signed-in area (`SIGNED_IN_ONLY` in src/proxy.ts; the test fails if a page
 * there is missing here), and the two pages opened from an emailed link, whose addresses carry a
 * one-time token. Any letter case, so an odd spelling is left out rather than reported. The privacy
 * policy (src/app/privacy) states this list.
 */
const PRIVATE_PAGE = /^\/(monitors|account|reset-password|verify-email)(\/|$)/i;

/**
 * The address to report for a page view or a page-speed reading: origin and path only, with no query
 * string or fragment. Null means report nothing.
 */
export function reportedUrl(url: string, signals: PrivacySignals): string | null {
  if (signals.globalPrivacyControl || signals.doNotTrack === '1') return null;
  const { origin, pathname } = new URL(url);
  return PRIVATE_PAGE.test(pathname) ? null : origin + pathname;
}
