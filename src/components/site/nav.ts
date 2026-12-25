/**
 * The site's main sections, in header order. Labels are the pages' own h1 words.
 * The account link is separate (see AccountLink).
 */
export const MAIN_NAV = [
  { href: '/models', label: 'Models' },
  { href: '/changes', label: 'Changes' },
  { href: '/methodology', label: 'Methodology' },
  { href: '/monitors', label: 'Monitors' },
] as const;
