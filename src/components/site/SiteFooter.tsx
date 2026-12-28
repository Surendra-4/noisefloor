import Link from 'next/link';
import { Suspense } from 'react';
import { site } from '@/config/site';
import { FeedIcon } from '../icons';
import styles from './SiteFooter.module.css';

/** Each label is the linked page's own h1 word. */
interface FooterGroup {
  label: string;
  links: ReadonlyArray<{ href: string; label: string }>;
  /** Ends the group with the account link ("Sign in" or "Account"). */
  account?: boolean;
}

const GROUPS: readonly FooterGroup[] = [
  {
    label: 'Data',
    links: [
      { href: '/models', label: 'Models' },
      { href: '/changes', label: 'Changes' },
    ],
  },
  {
    label: 'Method',
    links: [
      { href: '/methodology', label: 'Methodology' },
      { href: '/faq', label: 'FAQ' },
      { href: '/guides', label: 'Guides' },
      { href: '/glossary', label: 'Glossary' },
    ],
  },
  {
    label: 'Monitors',
    links: [
      { href: '/monitors', label: 'Monitors' },
      { href: '/private-monitors', label: 'Private monitors' },
      { href: '/docs', label: 'Docs' },
      { href: '/pricing', label: 'Pricing' },
    ],
    account: true,
  },
  {
    label: 'Site',
    links: [
      { href: '/about', label: 'About' },
      { href: '/privacy', label: 'Privacy' },
      { href: '/terms', label: 'Terms' },
    ],
  },
];

const signInLink = <Link href="/login">Sign in</Link>;

/**
 * Same rule as the top bar's AccountLink: "Account" when signed in, otherwise "Sign in". Reads cookies.
 * The session code is imported on demand: a static import would pull the database client into this
 * module's graph and make the footer an async module for every page that renders it.
 */
async function SessionFooterAccountLink() {
  const { getCurrentUser } = await import('@/server/auth/current-user');
  return (await getCurrentUser()) ? <Link href="/account">Account</Link> : signInLink;
}

/** Under the name: the change feed and, when the owner has set them, how to get in touch and the source code. */
export function IdentityLinks() {
  return (
    <ul className={styles.identityLinks}>
      <li>
        <a className={styles.feed} href="/changes.xml">
          <FeedIcon size={16} />
          <span>Change feed</span>
        </a>
      </li>
      {site.contactEmail ? (
        <li>
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </li>
      ) : site.issuesUrl ? (
        <li>
          {/* The about page's contact section: src/app/about/owner.tsx renders it under the same condition. */}
          <Link href="/about#contact">Contact</Link>
        </li>
      ) : null}
      {site.repoUrl ? (
        <li>
          <a href={site.repoUrl}>Source code</a>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * The footer: the site's identity, four link groups, and its one stated limit. Only the account link
 * depends on the session; it streams in behind its own Suspense boundary (signed-out fallback, as in
 * the top bar), so the rest of the footer stays in the static shell.
 */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className="page">
        <div className={styles.grid}>
          <div className={styles.identity}>
            <p className={styles.name}>{site.name}</p>
            <p className={styles.tagline}>{site.tagline}</p>
            <IdentityLinks />
          </div>

          <nav aria-label="Footer" className={styles.groups}>
            {GROUPS.map((g) => (
              <div key={g.label}>
                {/* A label, not a heading: the page outline should end with the page's content, not navigation. */}
                <p className={styles.groupLabel}>{g.label}</p>
                <ul className={styles.links}>
                  {g.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href}>{l.label}</Link>
                    </li>
                  ))}
                  {g.account ? (
                    <li>
                      <Suspense fallback={signInLink}>
                        <SessionFooterAccountLink />
                      </Suspense>
                    </li>
                  ) : null}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <p className={styles.limit}>
          <strong>Limit:</strong> {site.name} measures model APIs, not chat apps: system prompts and routing inside
          consumer apps such as ChatGPT are outside what it can see.
        </p>
      </div>
    </footer>
  );
}
