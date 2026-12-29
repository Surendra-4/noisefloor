/**
 * What the public results hold right now, in words for the reading pages. Computed from the same site
 * summary the home page reads, so a page never says "nothing measured yet" after real runs, or the
 * reverse. Sentences use the tiny markup of components/read/Rich.tsx (links as [label](href)).
 */
import { formatDay, formatPlural, pluralWord } from '@/components/format';
import type { Day } from '@/core/types';
import type { ModelSummary } from '@/db/read-models';

export interface PublicCoverage {
  /** True once any real (not simulated) model has a completed run. */
  measured: boolean;
  /** Real models still tracked that have at least one completed run. */
  trackedModels: number;
  /** First day a real model was measured; null before the first real run. */
  since: Day | null;
  /** Latest day a real model was measured. */
  latestDay: Day | null;
  /** Simulated (demo) models are listed too. */
  hasSimulated: boolean;
}

type CoverageModel = Pick<ModelSummary, 'simulated' | 'active' | 'firstDay' | 'lastDay'>;

export function publicCoverage({ models }: { models: readonly CoverageModel[] }): PublicCoverage {
  const real = models.filter((m) => !m.simulated && m.lastDay !== null);
  const firstDays = real.map((m) => m.firstDay ?? m.lastDay!).sort();
  const lastDays = real.map((m) => m.lastDay!).sort();
  return {
    measured: real.length > 0,
    trackedModels: real.filter((m) => m.active).length,
    since: firstDays[0] ?? null,
    latestDay: lastDays.at(-1) ?? null,
    hasSimulated: models.some((m) => m.simulated),
  };
}

/**
 * A few sentences on what the public results are: none yet, or real measurements since a day. Models join at
 * different times, so the first day is when tracking began, never how long each model has been tracked.
 */
export function coverageSentence(c: PublicCoverage): string {
  if (!c.measured || !c.since) {
    return 'No real model has been measured yet: until the first production run, the [public results](/models) show only empty states or simulated models labelled as simulated.';
  }
  const own = pluralWord(c.trackedModels, 'its page gives its first day', "each model's page gives its own first day");
  const now = c.trackedModels > 0 ? `; ${formatPlural(c.trackedModels, 'model API')} ${pluralWord(c.trackedModels, 'is', 'are')} tracked now, and ${own}` : '';
  const latest = c.latestDay && c.latestDay !== c.since ? ` The latest run was on ${formatDay(c.latestDay)}.` : '';
  const demo = c.hasSimulated ? ' Models labelled simulated are demo data, not measurements.' : '';
  return `The [public results](/models) are real measurements, posted after each daily run. Tracking began on ${formatDay(c.since)}${now}.${latest}${demo}`;
}
