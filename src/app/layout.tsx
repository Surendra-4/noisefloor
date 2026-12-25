import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import localFont from 'next/font/local';
import { site } from '@/config/site';
import { SiteFooter } from '@/components/site/SiteFooter';
import { AccountLink, SiteHeader } from '@/components/site/SiteHeader';
import { SessionAccountLink } from '@/components/app/SessionAccountLink';
import { SiteDemoNotice } from './_lib/site-demo-notice';
import './globals.css';

// Inter, variable (wght 400-600, opsz 14-32), latin subset, self-hosted: the CSP allows font-src 'self' only.
// Licence: public/fonts/OFL-Inter.txt. Code and ids use the system mono stack (--font-mono), no file.
const inter = localFont({
  src: [
    { path: '../../public/fonts/inter-latin.woff2', weight: '400 600', style: 'normal' },
    { path: '../../public/fonts/inter-italic-latin.woff2', weight: '400 600', style: 'italic' },
  ],
  variable: '--font-inter',
  display: 'swap',
  adjustFontFallback: 'Arial',
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name}: ${site.tagline}`, template: `%s · ${site.name}` },
  description: site.description,
  applicationName: site.name,
  openGraph: { type: 'website', siteName: site.name, title: site.name, description: site.description, url: '/' },
  twitter: { card: 'summary', title: site.name, description: site.description },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={inter.variable}>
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
      </body>
    </html>
  );
}
