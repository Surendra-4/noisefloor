/**
 * Cached reads for public pages. Every public page reads through these so the daily run can refresh
 * the whole site with one tag: call `revalidateTag('metrics')` (or `updateTag`) after a run completes.
 */
import { cacheLife, cacheTag } from 'next/cache';
import { getDb } from '@/db/client';
import type { ChangeKind } from '@/db/read-models';
import { getChange, getLatestItemOutcomes, getLatestRunTime, getModelDetail, getSiteSummary, listChanges, listModels } from '@/db/queries';

/** Cache tag shared by every public read. */
export const METRICS_TAG = 'metrics';

export async function loadSiteSummary() {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return getSiteSummary(getDb());
}

export async function loadModels() {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return listModels(getDb());
}

export async function loadModelDetail(modelId: string) {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return getModelDetail(getDb(), modelId);
}

export async function loadChanges(opts: { limit?: number; modelId?: string; kinds?: ChangeKind[] } = {}) {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return listChanges(getDb(), opts);
}

/** Per model, the per-question outcomes of its latest complete run (the record line). */
export async function loadLatestItemOutcomes() {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return getLatestItemOutcomes(getDb());
}

/** When the latest run day's last complete run finished (the home page's results line). */
export async function loadLatestRunTime() {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return getLatestRunTime(getDb());
}

export async function loadChange(id: string) {
  'use cache';
  cacheLife('hours');
  cacheTag(METRICS_TAG);
  return getChange(getDb(), id);
}
