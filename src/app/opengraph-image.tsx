import { boardHeadline } from '@/components/home/Board';
import { formatDay, formatPlural } from '@/components/format';
import { site } from '@/config/site';
import { loadSiteSummary } from './_lib/data';
import { OG_SIZE, shareImage } from './_og/og';

export const alt = `${site.name}: ${site.tagline}`;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** Site default: the home page's headline and lede. */
export default async function Image() {
  const summary = await loadSiteSummary();
  // No `today`: a share image is cached and re-shared for days, so it always writes the run date out.
  const headline = boardHeadline(summary);
  const models = summary.models.filter((m) => m.active).length;
  return shareImage({
    title: headline.sentence,
    sentence:
      headline.note ??
      `Every day ${site.name} asks ${formatPlural(models, 'AI model API')} the same ${summary.suite.items} questions, and flags a model only when its answers change more than its normal day\u2011to\u2011day variation.`,
    simulated: summary.hasSimulated,
    foot: summary.lastRunDay ? `Last run ${formatDay(summary.lastRunDay)}` : undefined,
  });
}
