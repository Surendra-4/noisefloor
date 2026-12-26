import { site } from '@/config/site';

/** The terms' names and date in one place: the page, its share image and the sitemap read them. */
export const TERMS_OF_USE = {
  path: '/terms',
  title: 'Terms of use',
  description: `The terms for using ${site.name}: what the public readings are and are not, accounts, private monitors on your own API key, and acceptable use.`,
  h1: 'Terms of use',
  lede: `What you can expect from ${site.name}, and what it asks of you. By using the site you accept these terms.`,
  /** YYYY-MM-DD. Change it whenever the terms' substance changes. */
  updated: '2026-12-26',
} as const;
