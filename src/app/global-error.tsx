'use client';

import type { CSSProperties } from 'react';
import { site } from '@/config/site';
import ErrorPage from './error';
import './globals.css';

/** Shown when the root layout itself fails. It replaces that layout, so it brings its own document, styles and title. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    // The layout sets --font-inter to the site's font file; without a value, --font-sans would be invalid.
    <html lang="en-GB" style={{ '--font-inter': 'system-ui' } as CSSProperties}>
      <body>
        <title>{`This page failed to load · ${site.name}`}</title>
        <main>
          <ErrorPage {...props} />
        </main>
      </body>
    </html>
  );
}
