import { site } from '@/config/site';

/** The policy's names and date in one place: the page, its share image and the sitemap read them. */
export const PRIVACY = {
  path: '/privacy',
  title: 'Privacy policy',
  description: `What ${site.name} records about visitors and account holders, why, which companies handle it, how long it is kept, and how to delete an account.`,
  h1: 'Privacy policy',
  lede: `What ${site.name} records about you, why, who else handles it, and how long it is kept.`,
  /** YYYY-MM-DD. Change it whenever the policy's substance changes. */
  updated: '2026-12-26',
} as const;
