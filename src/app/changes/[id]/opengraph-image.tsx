import { notFound } from 'next/navigation';
import { changeTitle, describeChange } from '@/components/changes/describe';
import { formatDay } from '@/components/format';
import { CHANGE_BADGES } from '@/components/StateBadge';
import { site } from '@/config/site';
import { loadChange } from '../../_lib/data';
import { OG_SIZE, shareImage } from '../../_og/og';

export const alt = `A flagged change in an AI model, with its size and 95% interval, on ${site.name}`;
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await loadChange(id);
  if (!c) notFound();
  const badge = CHANGE_BADGES[c.kind];
  return shareImage({
    title: changeTitle(c),
    badge: { word: badge.word, tone: badge.tone, shape: badge.shape },
    sentence: describeChange(c, c.evidence),
    simulated: c.simulated,
    meta: c.vendor,
    foot: `Detected ${formatDay(c.detectedDay)}`,
  });
}
