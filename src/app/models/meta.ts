import { site } from '@/config/site';

/** The page's names in one place: the page and its share image read them. */
export const PAGE = {
  title: 'AI model API quality and speed, tested daily',
  h1: 'Models',
  lede: `Every model ${site.name} sends its test suite to each day, with its latest readings.`,
} as const;
