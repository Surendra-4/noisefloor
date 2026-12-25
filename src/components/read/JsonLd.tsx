import { site } from '@/config/site';
import type { Crumb } from '../Breadcrumbs';

/** One schema.org JSON-LD block. `<` is escaped so text inside cannot close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

const absolute = (path: string) => `${site.url}${path === '/' ? '' : path}`;

/** The site as an organization: emitted in full on the home page, referenced by `@id` as publisher elsewhere. */
export const organization = { '@type': 'Organization', '@id': `${site.url}/#organization`, name: site.name, url: site.url } as const;

/**
 * BreadcrumbList for a page: the home page, the crumbs shown on it, then the page itself. The visible
 * trail never starts with "Home"; the structured one always does, so search engines see the path.
 */
export function breadcrumbLd(crumbs: Crumb[], current: { label: string; path: string }) {
  const trail = crumbs[0]?.href === '/' ? crumbs : [{ href: '/', label: 'Home' }, ...crumbs];
  const items = [...trail, { label: current.label, href: current.path }];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: absolute(c.href) })),
  };
}

/** TechArticle (or Article) with its dates, for long-form pages. */
export function articleLd({
  type = 'TechArticle',
  headline,
  description,
  path,
  published,
  modified,
}: {
  type?: 'TechArticle' | 'Article';
  headline: string;
  description: string;
  path: string;
  published: string;
  modified: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    headline,
    description,
    url: absolute(path),
    mainEntityOfPage: absolute(path),
    datePublished: published,
    dateModified: modified,
    inLanguage: 'en',
    publisher: organization,
  };
}
