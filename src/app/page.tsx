import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { isBehaviourChange } from '@/components/changes/describe';
import { formatCount, formatPlural, toMetricKey } from '@/components/format';
import { HomeView } from '@/components/home/HomeView';
import { testedModels } from '@/components/models/reading';
import { JsonLd, organization, website } from '@/components/read/JsonLd';
import type { MethodExample } from '@/components/home/MethodSection';
import type { Day } from '@/core/types';
import type { ChangeSummary, SiteSummary } from '@/db/read-models';
import { loadChange, loadChanges, loadLatestItemOutcomes, loadLatestRunTime, loadModelDetail, loadSiteSummary } from './_lib/data';
import { pageMetadata } from './_lib/seo';

/**
 * The status headline stays the H1 (it is the product); the title and description carry the topic. The
 * layout's title template does not apply to a page in its own segment, so the brand is written here.
 */
export async function generateMetadata(): Promise<Metadata> {
  const summary = await loadSiteSummary();
  const apis = testedModels(summary.models).length;
  const description =
    apis > 0 && summary.suite.items > 0
      ? `Every day ${site.name} sends the same ${formatCount(summary.suite.items)} questions to ${formatPlural(apis, 'AI model API')} and flags a model only when its results move more than normal variation. Free to read.`
      : site.description;
  return pageMetadata({ title: `Daily quality monitor for AI model APIs · ${site.name}`, absolute: true, description, path: '/' });
}

export default async function Home() {
  const [summary, changes, outcomes, runTime, today] = await Promise.all([
    loadSiteSummary(),
    loadChanges({ limit: 6, kinds: ['shift', 'alias'] }),
    loadLatestItemOutcomes(),
    loadLatestRunTime(),
    currentDay(),
  ]);
  const example = await pickExample(summary, changes);

  const jsonLd = { '@context': 'https://schema.org', '@graph': [website, organization] };

  return (
    <>
      <JsonLd data={jsonLd} />
      <HomeView
        summary={summary}
        outcomes={outcomes}
        runTime={runTime}
        today={today}
        changes={changes}
        example={example}
        falseAlarmsPerYear={detectConfig.falseAlarmsPerYear}
      />
    </>
  );
}

const DAY_MS = 86_400_000;

/**
 * The current UTC day, for the headline's "today". Cached like the page's data, but never past the
 * next UTC midnight, so "today" is only said of the day it is.
 */
async function currentDay(): Promise<Day> {
  'use cache';
  const now = Date.now();
  const revalidate = Math.max(60, Math.min(3600, Math.ceil((DAY_MS - (now % DAY_MS)) / 1000)));
  cacheLife({ stale: Math.min(300, revalidate), revalidate, expire: 86_400 });
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * The method chart: a flagged sustained shift when one exists (a simulated model's first, so demo data
 * shows the mechanism), otherwise the quality series of the first model with readings.
 */
async function pickExample(summary: SiteSummary, changes: ChangeSummary[]): Promise<MethodExample | null> {
  // Prefer a behaviour shift (what resets a counter), on a simulated model when one exists.
  const shifts = changes.filter((c) => c.kind === 'shift' && isBehaviourChange(c));
  const shift = shifts.find((c) => c.simulated) ?? shifts[0];
  if (shift) {
    const detail = await loadChange(shift.id);
    if (detail && detail.series.length > 0) {
      return {
        modelName: detail.modelName,
        simulated: detail.simulated,
        metric: toMetricKey(detail.metric),
        points: detail.series,
        changes: [detail],
      };
    }
  }
  const model = summary.models.find((m) => m.simulated && m.lastDay) ?? summary.models.find((m) => m.lastDay);
  if (!model) return null;
  const detail = await loadModelDetail(model.id);
  const points = detail?.series.quality.slice(-90) ?? [];
  if (points.length === 0) return null;
  return { modelName: model.name, simulated: model.simulated, metric: 'quality', points, changes: [] };
}
