import type { Metadata } from 'next';
import { site } from '@/config/site';
import { OG_SIZE } from '../_og/og';

export interface PageMeta {
  /** Without the brand. The layout's template adds ` · ${site.name}` unless `absolute` is set. */
  title: string;
  description: string;
  /** Site-relative path, the canonical: '/', '/models', '/guides/x'. */
  path: string;
  /** Use the title as written, with no brand suffix. */
  absolute?: boolean;
  type?: 'website' | 'article';
  /**
   * 'own' (default): the segment has an opengraph-image file; no images are set here, so the file is used.
   * A path: an image shared with another segment, e.g. '/docs/opengraph-image'.
   */
  image?: 'own' | string;
  robots?: Metadata['robots'];
  /** Machine-readable twins, e.g. { 'text/markdown': '/pricing.md' }. */
  types?: Record<string, string>;
}

/**
 * One place that builds a page's title, description, canonical, Open Graph and X card, so none of them is
 * inherited from the home page. Next.js replaces `openGraph` and `twitter` whole when a page sets them, so
 * each page states every field it needs here.
 */
export function pageMetadata({ title, description, path, absolute, type = 'website', image = 'own', robots, types }: PageMeta): Metadata {
  const social = absolute ? title : `${title} · ${site.name}`;
  const images = image === 'own' ? undefined : [{ url: image, ...OG_SIZE, alt: title }];
  return {
    title: absolute ? { absolute: title } : title,
    description,
    alternates: { canonical: path, ...(types ? { types } : {}) },
    openGraph: { siteName: site.name, locale: 'en_GB', type, title: social, description, url: path, ...(images ? { images } : {}) },
    twitter: { card: 'summary_large_image', title: social, description },
    ...(robots ? { robots } : {}),
  };
}
