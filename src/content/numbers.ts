/**
 * Numbers the reading pages state, derived from the code that uses them. Pages import these rather
 * than writing figures into prose, so a change to the config changes the pages.
 */
import { formatNumber as fmt, formatTimes as times } from '@/components/format';
import { costUsd, TRACKED_MODELS, UNTRACKED_MODELS } from '@/config/models';
import { detectConfig, monitorDetectConfig, monitorSensitivity, planLimits, runConfig } from '@/config/monitoring';
import { thresholdsForBudget } from '@/core/stats/cusum';
import { CAP_SHARE } from '@/core/stats/detector';
import { PROVIDERS } from '@/core/providers/registry';
import { CORE_SUITE } from '@/core/suite';
import { checksSchema } from '@/core/suite/checks';
import { CATEGORIES, type Category } from '@/core/suite/categories';
import { harnessVersion } from '@/server/pipeline/runner';
import { publicThresholds } from '@/server/pipeline/thresholds';

const items = CORE_SUITE.items;
const countBy = (c: Category) => items.filter((i) => i.category === c).length;

export const suiteNumbers = {
  version: CORE_SUITE.version,
  items: items.length,
  qualityItems: items.filter((i) => i.category !== 'refusal').length,
  refusalItems: countBy('refusal'),
  categories: (Object.keys(CATEGORIES) as Category[]).map((c) => ({ key: c, ...CATEGORIES[c], count: countBy(c) })),
  reps: runConfig.repsPerItem,
  callsPerModelPerDay: items.length * runConfig.repsPerItem,
  /** Items that set their own output cap instead of the run default. */
  ownCapItems: items.filter((i) => i.maxOutputTokens !== undefined).length,
  checkTypesUsed: new Set(items.flatMap((i) => i.checks.map((c) => c.type))).size,
};

const sendsFields = (m: (typeof TRACKED_MODELS)[number]) => !!m.extraBody && Object.keys(m.extraBody).length > 0;

/**
 * Harness versions as the runner computes them (suite + default output cap + a model's extra request
 * fields): the one shared by every tracked model sent no extra fields, and each tracked model's own.
 */
export const harnessNumbers = {
  shared: harnessVersion({}),
  sharedBy: TRACKED_MODELS.filter((m) => !sendsFields(m)).length,
  byModel: new Map(TRACKED_MODELS.map((m) => [m.id, harnessVersion(m)])),
};

const HOSTS = new Set(['groq', 'together', 'ovh', 'cloudflare', 'kilo']);
const hostedModels = TRACKED_MODELS.filter((m) => HOSTS.has(m.provider));

/** Open-weight models measured through a host that did not train them, and those hosts by name. */
export const hosted = {
  count: hostedModels.length,
  hosts: new Intl.ListFormat('en-GB', { type: 'conjunction' }).format([...new Set(hostedModels.map((m) => PROVIDERS[m.provider].label))]),
};

/** Tracked models whose daily run is paid for; the rest run on a free tier. */
const paidModels = TRACKED_MODELS.filter((m) => m.paidKey);
export const funding = {
  paid: paidModels,
  free: TRACKED_MODELS.length - paidModels.length,
};

const pub = publicThresholds();

export const publicDetection = {
  ...pub,
  /** In-control average run length the threshold is solved for, in days per stream. */
  arl0Target: (pub.streamBudget * 365) / pub.falseAlarmsPerYear,
  trackedModels: TRACKED_MODELS.length,
  alarmedMetrics: detectConfig.alarmedMetrics.length,
  streamsInUse: TRACKED_MODELS.length * detectConfig.alarmedMetrics.length,
  /** Largest move of one CUSUM arm in a single period. */
  cap: pub.k + CAP_SHARE * pub.h,
};

export type Sensitivity = keyof typeof monitorSensitivity;

/** Thresholds and false-alarm rates for each monitor sensitivity. */
export const monitorLevels = (Object.keys(monitorSensitivity) as Sensitivity[]).map((level) => {
  const perThousand = monitorSensitivity[level];
  const { h, anomalyZ } = thresholdsForBudget({
    streams: 1,
    periodsPerYear: monitorDetectConfig.periodsPerBudget,
    falseAlarmsPerYear: perThousand,
    k: monitorDetectConfig.k,
  });
  const arl0Runs = monitorDetectConfig.periodsPerBudget / perThousand;
  return { level, perThousand, h, anomalyZ, arl0Runs, arl0DaysHourly: arl0Runs / 24, arl0DaysDaily: arl0Runs };
});

/**
 * A worked example of what a monitor costs on the user's own bill. Token counts are an assumption
 * stated on the page; the price is the model's list price with its source.
 */
export function monitorCostExample() {
  const model = [...TRACKED_MODELS, ...UNTRACKED_MODELS].find((m) => m.id === 'anthropic/claude-haiku-5-5') ?? TRACKED_MODELS.find((m) => m.pricing)!;
  const inputTokens = 300;
  const outputTokens = 400;
  const prompts = planLimits.promptsPerMonitor;
  const samples = planLimits.maxSamplesPerPrompt;
  const runsPerDay = 24;
  const perCall = costUsd(model.pricing, inputTokens, outputTokens)!;
  const callsPerDay = prompts * samples * runsPerDay;
  return {
    model,
    inputTokens,
    outputTokens,
    prompts,
    samples,
    runsPerDay,
    perCall,
    callsPerDay,
    perDay: perCall * callsPerDay,
    per30Days: perCall * callsPerDay * 30,
    dailyScheduleCallsPerDay: prompts * samples,
  };
}

/** Plain number formatting for prose: 18250 → "18,250"; 8.6465 → "8.65"; negatives with a true minus. */
export { fmt, times };

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Small counts in words, as running text writes them: 10 → "ten"; 12 → "12". */
export const inWords = (n: number) => WORDS[n] ?? fmt(n);
export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const usd = (n: number, digits = 2) => `$${fmt(n, digits)}`;

/** A probability as a percentage for prose and tables: 0.873 → "87%", 0.003 → "under 1%". */
export const share = (x: number) => (x > 0 && x < 0.005 ? 'under 1%' : x < 1 && x > 0.995 ? 'over 99%' : `${fmt(x * 100)}%`);

/** Fewest and most checks a prompt may have, read from `checksSchema` itself rather than copied. */
export const checkLimits = (() => {
  const fits = (n: number) => checksSchema.safeParse(Array.from({ length: n }, () => ({ type: 'json_valid' }))).success;
  let min = 0;
  while (!fits(min) && min < 100) min++;
  let max = min;
  while (fits(max + 1) && max < 100) max++;
  return { min, max };
})();
