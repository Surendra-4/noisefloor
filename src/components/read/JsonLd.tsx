import { site } from '@/config/site';
import type { Crumb } from '../Breadcrumbs';

/** One schema.org JSON-LD block. `<` is escaped so text inside cannot close the script tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

const absolute = (path: string) => `${site.url}${path === '/' ? '' : path}`;

/** The site as an organization, in full. Optional fields appear only when configured. */
export const organization = {
  '@type': 'Organization',
  '@id': `${site.url}/#organization`,
  name: site.name,
  url: site.url,
  description: site.description,
  logo: { '@type': 'ImageObject', url: `${site.url}/apple-icon`, width: 180, height: 180 },
  ...(site.contactEmail ? { email: site.contactEmail } : {}),
  ...(site.repoUrl ? { sameAs: [site.repoUrl] } : {}),
} as const;

/** The site itself, published by the organization above. */
export const website = {
  '@type': 'WebSite',
  '@id': `${site.url}/#website`,
  name: site.name,
  url: site.url,
  description: site.description,
  inLanguage: 'en-GB',
  publisher: { '@id': organization['@id'] },
} as const;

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

/**
 * Article (or TechArticle) for a long-form page: its dates, its share image, the organization as author
 * and publisher. Dates are given as days ('2026-12-25') and written as UTC midnight.
 */
export function articleLd({
  type = 'Article',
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
    image: [absolute(`${path}/opengraph-image`)],
    datePublished: `${published}T00:00:00Z`,
    dateModified: `${modified}T00:00:00Z`,
    inLanguage: 'en-GB',
    author: { '@type': 'Organization', '@id': organization['@id'], name: site.name, url: absolute('/about') },
    publisher: organization,
    isPartOf: { '@id': website['@id'] },
  };
}
