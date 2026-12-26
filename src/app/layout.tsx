import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import localFont from 'next/font/local';
import { site } from '@/config/site';
import { SiteFooter } from '@/components/site/SiteFooter';
import { AccountLink, SiteHeader } from '@/components/site/SiteHeader';
import { Telemetry } from '@/components/site/Telemetry';
import { SessionAccountLink } from '@/components/app/SessionAccountLink';
import { SiteDemoNotice } from './_lib/site-demo-notice';
import './globals.css';

// Inter, variable (wght 400-600, opsz 14-32), latin subset, self-hosted: the CSP allows font-src 'self' only.
// Licence: public/fonts/OFL-Inter.txt. Code and ids use the system mono stack (--font-mono), no file.
const inter = localFont({
  src: [{ path: '../../public/fonts/inter-latin.woff2', weight: '400 600', style: 'normal' }],
  variable: '--font-inter',
  display: 'swap',
  adjustFontFallback: 'Arial',
});

// The italic face is its own call so it is not preloaded: preload applies to every file of one call
// (node_modules/next/dist/docs/app/api-reference/components/font.md, `preload`), and few pages use
// italics. The browser fetches it when a page renders an element that src/styles/fonts.css points at it.
const interItalic = localFont({
  src: [{ path: '../../public/fonts/inter-italic-latin.woff2', weight: '400 600', style: 'italic' }],
  variable: '--font-inter-italic',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name}: ${site.tagline}`, template: `%s · ${site.name}` },
  description: site.description,
  applicationName: site.name,
  // No title, description or url: a page that sets none must not share the home page's. Pages set them
  // through pageMetadata (./_lib/seo.ts), which replaces these objects whole.
  openGraph: { type: 'website', siteName: site.name, locale: 'en_GB' },
  twitter: { card: 'summary_large_image' },
  verification: {
    ...(site.googleVerification ? { google: site.googleVerification } : {}),
    ...(site.bingVerification ? { other: { 'msvalidate.01': site.bingVerification } } : {}),
  },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${interItalic.variable}`}>
      <body>
        {/* Feed autodiscovery. Not in `metadata.alternates`: pages set their own `alternates` (canonical), which replaces the layout's. React hoists this into <head>. */}
        <link rel="alternate" type="application/atom+xml" href="/changes.xml" title={`${site.name} change feed`} />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SiteHeader
          account={
            <Suspense fallback={<AccountLink signedIn={false} />}>
              <SessionAccountLink />
            </Suspense>
          }
        />
        <Suspense fallback={null}>
          <SiteDemoNotice />
        </Suspense>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
        {/* Only the production site on Vercel serves the scripts these load; elsewhere they would only fail. */}
        {process.env.VERCEL_ENV === 'production' ? <Telemetry /> : null}
      </body>
    </html>
  );
}
