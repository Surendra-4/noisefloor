import { testedModels } from '@/components/models/reading';
import { site } from '@/config/site';
import { publicCoverage } from '@/content/coverage';
import { suiteNumbers } from '@/content/numbers';
import { loadSiteSummary } from '../_lib/data';
import { OG_SIZE, shareImage } from '../_og/og';
import { aboutLede } from './lede';

export const alt = `About ${site.name}: how models are chosen and how to cite`;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's H1 and lede, word for word, from the same cached summary the page reads. */
export default async function Image() {
  const summary = await loadSiteSummary();
  const models = testedModels(summary.models).length;
  return shareImage({
    title: `About ${site.name}`,
    sentence: aboutLede({ items: suiteNumbers.items, models, since: publicCoverage(summary).since }),
  });
}
