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

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The JSON API is for programs. Its readings are on the model pages, which are the pages to index.
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ];
  },
};

export default nextConfig;
