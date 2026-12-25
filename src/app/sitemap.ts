import type { MetadataRoute } from 'next';
import { cacheLife, cacheTag } from 'next/cache';
import { site } from '@/config/site';
import { PAGE_DATES } from '@/content/dates';
import { loadChanges, loadSiteSummary, METRICS_TAG } from './_lib/data';

const url = (path: string) => `${site.url}${path}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * Every public page. Reading pages carry their content dates; data pages carry the day of the data
 * they show, so a crawler revisits a model page when it has a new reading.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);

  const [summary, changes] = await Promise.all([loadSiteSummary(), loadChanges()]);
  const lastRun = summary.lastRunDay ? day(summary.lastRunDay) : undefined;

  const pages: MetadataRoute.Sitemap = [
    { url: url('/'), lastModified: lastRun, changeFrequency: 'daily', priority: 1 },
    { url: url('/models'), lastModified: lastRun, changeFrequency: 'daily', priority: 0.9 },
    { url: url('/changes'), lastModified: changes[0] ? day(changes[0].detectedDay) : lastRun, changeFrequency: 'daily', priority: 0.8 },
    { url: url('/methodology'), lastModified: day(PAGE_DATES.methodology.updated), changeFrequency: 'monthly', priority: 0.8 },
    { url: url('/guides'), lastModified: day(PAGE_DATES.guideChatgpt.updated), changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/guides/did-chatgpt-get-dumber'), lastModified: day(PAGE_DATES.guideChatgpt.updated), changeFrequency: 'monthly', priority: 0.7 },
    { url: url('/faq'), lastModified: day(PAGE_DATES.faq.updated), changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/docs'), lastModified: day(PAGE_DATES.docs.updated), changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/docs/checks'), lastModified: day(PAGE_DATES.docs.updated), changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/docs/alerts'), lastModified: day(PAGE_DATES.docs.updated), changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/docs/api'), lastModified: day(PAGE_DATES.docs.updated), changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/pricing'), lastModified: day(PAGE_DATES.pricing.updated), changeFrequency: 'monthly', priority: 0.5 },
  ];

  const models: MetadataRoute.Sitemap = summary.models
    // A model that is no longer tracked keeps its page but is marked noindex, so it is not listed here.
    .filter((m) => m.active && m.lastDay !== null)
    .map((m) => ({ url: url(`/models/${m.id}`), lastModified: day(m.lastDay!), changeFrequency: 'daily', priority: m.simulated ? 0.3 : 0.7 }));

  const changePages: MetadataRoute.Sitemap = changes.map((c) => ({
    url: url(`/changes/${c.id}`),
    lastModified: day(c.detectedDay),
    changeFrequency: 'monthly',
    priority: c.simulated ? 0.2 : 0.6,
  }));

  return [...pages, ...models, ...changePages];
}
