import { notFound } from 'next/navigation';
import { formatDay, formatDays } from '@/components/format';
import { modelAnswer } from '@/components/models/answer';
import { servedBy } from '@/components/models/ModelsTable';
import { STATUS_BADGES } from '@/components/StateBadge';
import { site } from '@/config/site';
import type { ModelSummary } from '@/db/read-models';
import { loadLatestItemOutcomes, loadModelDetail } from '../../../_lib/data';
import { OG_SIZE, shareImage } from '../../../_og/og';

export const alt = `A model's state, its latest finding and its latest per-question record, on ${site.name}`;
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ provider: string; model: string }> }) {
  const { provider, model } = await params;
  const [detail, records] = await Promise.all([loadModelDetail(`${provider}/${model}`), loadLatestItemOutcomes()]);
  if (!detail) notFound();
  const s = detail.summary;
  const badge = STATUS_BADGES[s.status];
  const record = records.get(s.id);
  const day = record?.day ?? s.lastDay;
  return shareImage({
    title: s.name,
    sentence: modelAnswer(detail).headline,
    badge: { word: badge.word, tone: badge.tone, shape: badge.shape },
    note: daysNote(s),
    outcomes: record?.outcomes ?? null,
    changed: record?.day != null && s.lastChange?.detectedDay === record.day,
    simulated: s.simulated,
    meta: servedByLine(s),
    foot: day ? `Last run ${formatDay(day)}` : undefined,
  });
}

/** The page header's day count in words; none while calibrating or before the first run. */
function daysNote(s: ModelSummary): string | undefined {
  const days = s.daysSinceChange;
  if (days == null || s.status === 'calibrating' || s.status === 'no_data') return undefined;
  const count = formatDays(days);
  return s.neverChanged ? `${count} tracked, no change` : `${count} since last change`;
}

/** "Google" or "Google · served by Cloudflare Workers AI": the same model name can come from two hosts. */
function servedByLine(s: ModelSummary): string {
  const host = servedBy(s);
  return host ? `${s.vendor} · served by ${host}` : s.vendor;
}
