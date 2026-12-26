import { site } from '@/config/site';

/** The page's names in one place: the page and its share image read them. */
export const PAGE = {
  title: `${site.name} FAQ: results, flags, monitors and data`,
  h1: 'FAQ',
  lede: 'Each answer starts with the short version. The methodology has the full detail.',
} as const;
