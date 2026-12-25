import type { MetadataRoute } from 'next';
import { cacheLife, cacheTag } from 'next/cache';
import { isPublishable } from '@/components/models/reading';
import { site } from '@/config/site';
import { newestGuideUpdate, PAGE_DATES } from '@/content/dates';
import { loadChanges, loadSiteSummary, METRICS_TAG } from './_lib/data';

const url = (path: string) => `${site.url}${path}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * Every public page that may be indexed. Reading pages carry their content dates; data pages carry the
 * day of the data they show, so a crawler revisits a model page when it has a new reading.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);

  const [summary, changes] = await Promise.all([loadSiteSummary(), loadChanges()]);
  const lastRun = summary.lastRunDay ? day(summary.lastRunDay) : undefined;

  const reading = (path: string, dates: { updated: string }, priority: number): MetadataRoute.Sitemap[number] => ({
    url: url(path),
    lastModified: day(dates.updated),
    changeFrequency: 'monthly',
    priority,
  });

  const pages: MetadataRoute.Sitemap = [
    { url: url('/'), lastModified: lastRun, changeFrequency: 'daily', priority: 1 },
    { url: url('/models'), lastModified: lastRun, changeFrequency: 'daily', priority: 0.9 },
    // The empty change log does not change when a run finds nothing, so it carries no date until a flag.
    { url: url('/changes'), lastModified: changes[0] ? day(changes[0].detectedDay) : undefined, changeFrequency: 'daily', priority: 0.8 },
    reading('/methodology', PAGE_DATES.methodology, 0.8),
    reading('/guides', { updated: newestGuideUpdate() }, 0.5),
    reading('/guides/did-chatgpt-get-dumber', PAGE_DATES.guideChatgpt, 0.7),
    reading('/guides/detect-silent-model-updates', PAGE_DATES.guideDetect, 0.7),
    reading('/guides/model-aliases-and-pinned-versions', PAGE_DATES.guideAliases, 0.7),
    reading('/guides/llm-eval-sample-size', PAGE_DATES.guideSampleSize, 0.7),
    reading('/glossary', PAGE_DATES.glossary, 0.5),
    reading('/faq', PAGE_DATES.faq, 0.6),
    reading('/docs', PAGE_DATES.docs, 0.6),
    reading('/docs/checks', PAGE_DATES.docs, 0.5),
    reading('/docs/alerts', PAGE_DATES.docs, 0.5),
    reading('/docs/api', PAGE_DATES.docs, 0.5),
    reading('/private-monitors', PAGE_DATES.privateMonitors, 0.6),
    reading('/pricing', PAGE_DATES.pricing, 0.5),
    reading('/about', PAGE_DATES.about, 0.5),
  ];

  const models: MetadataRoute.Sitemap = summary.models
    // Only pages that may be indexed: a model that is still tracked, is not simulated and has a scored
    // reading (the model page's own rule). The others keep their pages but carry noindex.
    .filter((m) => m.active && isPublishable(m))
    .map((m) => ({
      url: url(`/models/${m.id}`),
      lastModified: m.lastDay ? day(m.lastDay) : undefined,
      changeFrequency: 'daily',
      priority: 0.7,
    }));

  const changePages: MetadataRoute.Sitemap = changes.map((c) => ({
    url: url(`/changes/${c.id}`),
    lastModified: day(c.detectedDay),
    changeFrequency: 'monthly',
    priority: c.simulated ? 0.2 : 0.6,
  }));

  return [...pages, ...models, ...changePages];
}
