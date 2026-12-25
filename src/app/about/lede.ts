import { formatDay, formatPlural } from '@/components/format';
import { site } from '@/config/site';
import type { PublicCoverage } from '@/content/coverage';

/**
 * The About page's opening, shared with its share image. `models` is the count of real (not simulated)
 * model APIs still tracked; the tracking date is left out until a real model has been measured.
 */
export function aboutLede({ items, models, since }: { items: number; models: number; since: PublicCoverage['since'] }): string {
  const began = since ? ` Tracking began on ${formatDay(since)}.` : '';
  return `${site.name} is a daily test of AI model APIs. It sends the same ${items} questions to ${formatPlural(models, 'model API')} once a day, grades the answers with fixed rules, and publishes every result.${began}`;
}
