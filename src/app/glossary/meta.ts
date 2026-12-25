import { site } from '@/config/site';

/** The glossary's names in one place: the page and its share image read them. */
export const GLOSSARY = {
  path: '/glossary',
  /** Without the brand; the layout's template adds it. */
  title: 'Glossary: model drift, aliases, pass rate',
  description: `Plain definitions of the terms ${site.name} uses: silent model update, model drift, alias, pinned snapshot, pass rate, refusal rate, time to first token.`,
  h1: 'Glossary',
  lede: `Plain definitions of the terms ${site.name} uses, each with a link to where the site measures or explains it.`,
} as const;
