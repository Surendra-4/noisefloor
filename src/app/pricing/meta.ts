import { site } from '@/config/site';

/** The page's names in one place: the page and its share image read them. */
export const PAGE = {
  title: `${site.name} pricing: free in beta, on your own API key`,
  h1: 'Pricing',
  lede: "Free during the beta. You bring your own model API key and pay your provider for your monitor's calls.",
} as const;
