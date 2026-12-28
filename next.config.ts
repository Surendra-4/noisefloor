import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';
// HSTS and upgrade-insecure-requests only make sense on an https origin; a local `pnpm start`
// over http://localhost would break with them.
const isHttps = (process.env.NEXT_PUBLIC_SITE_URL ?? '').startsWith('https://');

/**
 * A static policy, set here rather than per request in `src/proxy.ts`. A nonce-based policy would
 * force every page to render per request, which would throw away the cached public pages
 * (node_modules/next/dist/docs/app/guides/content-security-policy.md, "Static vs Dynamic Rendering").
 */
const csp = [
  "default-src 'self'",
  // Next.js streams the React payload as inline <script> tags, and without a nonce the only way to
  // allow them is 'unsafe-inline'. Dev also needs 'unsafe-eval' for React's error overlay.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  // Charts and tooltips set positions with React `style` props.
  "style-src 'self' 'unsafe-inline'",
  // The icon and OG images are served from this origin; charts may use data: URIs.
  "img-src 'self' data: blob:",
  // Fonts are self-hosted in public/fonts through next/font/local.
  "font-src 'self'",
  // The browser talks only to this origin. Provider APIs, Resend and webhooks are called from the server.
  // Dev adds the websocket used for hot reload.
  `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  // Forms post only to Server Actions on this origin.
  "form-action 'self'",
  // Nothing should embed the site (clickjacking on the sign-in and account pages).
  "frame-ancestors 'none'",
  ...(isHttps ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The site uses none of these browser features.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()' },
  // For browsers that predate frame-ancestors.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  // Two years. No includeSubDomains or preload: the owner's other subdomains are not ours to commit.
  ...(isHttps ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000' }] : []),
];

/**
 * The user agents that Next.js treats as "HTML-limited bots" on this site. For these it holds the response
 * until the page's metadata is ready and sends page data made without streamed metadata; everyone else gets
 * the browser's form.
 *
 * This is Next.js's own list (next/dist/shared/lib/router/utils/html-bots.js, version 16.5.3) without three
 * of its entries: "Chrome-Lighthouse", and the two patterns for Google's tools ("...-Google" and
 * "Google-..."). Those agents run the page's scripts. On Vercel a prerendered page reached them as the HTML
 * made for browsers with the data made for bots, the two did not match, and React threw the page away and
 * drew it again (error #418 in PageSpeed Insights and for Google-InspectionTool, 27 December 2026).
 * Googlebot itself was never on the list: Next.js has checked that it reads streamed metadata
 * (node_modules/next/dist/docs/app/api-reference/functions/generate-metadata.md, "Streaming metadata").
 *
 * The link-preview fetchers stay on it (Slack, X, Facebook, LinkedIn, Discord, WhatsApp and the rest). They
 * do not run scripts, so the mismatch cannot reach them, and for a page built on first request, such as a
 * new change page, they need the title and share image in the first <head>.
 *
 * Two shorter settings were tried on staging and rejected. A pattern that matches every agent, which is the
 * documented way to stop streaming metadata, gave every browser the mismatch on prerendered pages, because
 * those are always built in the browser's form. A pattern that matches nobody removed the mismatch, but
 * would let a link-preview fetcher be the first visitor of a new change page and find no metadata in its
 * <head>.
 *
 * src/config/html-limited-bots.test.ts fails when Next.js changes its list, so that this one is derived again.
 */
const HTML_LIMITED_BOTS =
  /Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight/i;

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  htmlLimitedBots: HTML_LIMITED_BOTS,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The JSON API is for programs. Its readings are on the model pages, which are the pages to index.
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ];
  },
};

export default nextConfig;
