/**
 * The words search engines, share cards and answer engines read about a model or a change: the dated
 * reading sentence, the meta description, which models count and which model pages may be indexed, and the
 * related-models line.
 * Pure functions over the read models (no I/O), so every sentence comes from stored numbers.
 */
import { detectConfig } from '@/config/monitoring';
import type { ChangeEvidence, ChangeSummary, MetricPoint, ModelDetail, ModelSummary } from '@/db/read-models';
import { describeChange, labelledChangeTitle, labelledName } from '../changes/describe';
import { formatDay, formatInterval, formatMs, formatPercent, formatPlural, formatTokensPerSecond } from '../format';
import { counterPhrase } from './answer';

/** Longest meta description: search results cut what is longer. */
export const DESCRIPTION_MAX = 160;

const SIMULATED = 'Simulated model. ';

/**
 * A model page carries data worth indexing once a real model has a scored quality reading. Until then
 * (only API errors, or no run yet) the page holds nothing a search result could promise, and a
 * simulated model is demo data, never a measurement.
 */
export function isPublishable(s: Pick<ModelSummary, 'simulated' | 'latest'>): boolean {
  return !s.simulated && s.latest.quality !== null;
}

/** The models the daily run tests: still tracked, and real rather than simulated. In the order given. */
export function testedModels<M extends Pick<ModelSummary, 'active' | 'simulated'>>(models: readonly M[]): M[] {
  return models.filter((m) => m.active && !m.simulated);
}

/**
 * The models whose pages may be indexed: still tracked, with a reading to publish. The sitemap, the text
 * twins and the list markup name only these; the others keep their pages but carry noindex.
 */
export function indexedModels<M extends Pick<ModelSummary, 'active' | 'simulated' | 'latest'>>(models: readonly M[]) {
  return models.filter((m): m is M & { latest: { quality: MetricPoint } } => m.active && isPublishable(m));
}

/** " (95% interval 87.4–96.6%)" style text, or nothing when the day has no interval. */
function interval(q: MetricPoint, before: string, after: string): string {
  return q.ciLow != null && q.ciHigh != null ? `${before}95% interval ${formatInterval('quality', q.ciLow, q.ciHigh)}${after}` : '';
}

/** Time to first token and output speed, only when both were measured on the quality reading's day. */
function sameDaySpeed(s: ModelSummary, day: string): { ttft: number; tps: number } | null {
  const { ttft, tps } = s.latest;
  return ttft && tps && ttft.day === day && tps.day === day ? { ttft: ttft.value, tps: tps.value } : null;
}

/**
 * The model page's first sentence, one an answer engine can quote on its own:
 * "On 25 Dec 2026, Gemini 3.5 Flash-Lite had a pass rate of 93.3% across 120 scored answers (95% interval
 * 87.4–96.6%) in Noisefloor’s daily run of fixed questions. Median time to first token was 1.30 s and
 * output speed 324 tokens/s."
 * It counts scored answers, not the suite: refusal checks are scored apart, so "of 144" would be wrong.
 * Null for a simulated model, a model no longer tracked, or one with no quality reading.
 */
export function readingSentence(detail: ModelDetail, siteName: string): string | null {
  const s = detail.summary;
  const q = s.latest.quality;
  if (s.simulated || !s.active || !q) return null;
  const reading = `On ${formatDay(q.day)}, ${s.name} had a pass rate of ${formatPercent(q.value)} across ${formatPlural(q.n, 'scored answer')}${interval(q, ' (', ')')} in ${siteName}’s daily run of fixed questions.`;
  const speed = sameDaySpeed(s, q.day);
  return speed
    ? `${reading} Median time to first token was ${formatMs(speed.ttft)} and output speed ${formatTokensPerSecond(speed.tps)}.`
    : reading;
}

/** The detector's state in a few words, for the description; null when there is nothing to say. */
function stateClause(detail: ModelDetail): string | null {
  const s = detail.summary;
  if (!s.active) return 'No longer tracked.';
  switch (s.status) {
    case 'calibrating': {
      const needed = detectConfig.minBaselineRate;
      const valid = Math.min(needed, detail.series.quality.filter((p) => p.state !== 'insufficient').length);
      return `Detector calibrating, day ${valid} of ${needed}.`;
    }
    case 'stable':
      return `No change detected ${counterPhrase(detail) ?? 'yet'}.`;
    case 'watching':
      return 'Watching, not flagged.';
    case 'changed':
      return s.lastChange ? `Change flagged on ${formatDay(s.lastChange.detectedDay)}.` : null;
    case 'no_data':
      return null;
  }
}

/** Cut at a word so the text fits the limit; a last resort for a very long name. */
function fit(text: string, max = DESCRIPTION_MAX): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/**
 * The model page's meta description, at most 160 characters: the latest pass rate with its day, sample
 * and interval, then the detector's state and the same day's speed, each only while the whole still fits.
 * "Gemini 3.5 Flash-Lite: 93.3% pass rate on 25 Dec 2026 (120 scored answers, 95% interval 87.4–96.6%).
 * Detector calibrating, day 2 of 7."
 */
export function modelDescription(detail: ModelDetail): string {
  const s = detail.summary;
  const prefix = s.simulated ? SIMULATED : '';
  const q = s.latest.quality;
  if (!q) {
    const none = !s.active
      ? `${s.name} is no longer tracked and has no scored reading.`
      : s.firstDay
        ? `${s.name} has no scored reading yet. It joined the daily run on ${formatDay(s.firstDay)}; a reading appears after its first run with valid answers.`
        : `${s.name} has no scored reading yet; a reading appears after its first run with valid answers.`;
    return fit(`${prefix}${none}`);
  }
  let text = `${prefix}${s.name}: ${formatPercent(q.value)} pass rate on ${formatDay(q.day)} (${formatPlural(q.n, 'scored answer')}${interval(q, ', ', '')}).`;
  const speed = sameDaySpeed(s, q.day);
  const extras = [stateClause(detail), speed ? `First token in ${formatMs(speed.ttft)}, ${formatTokensPerSecond(speed.tps)}.` : null];
  for (const extra of extras) {
    if (extra && text.length + 1 + extra.length <= DESCRIPTION_MAX) text = `${text} ${extra}`;
  }
  return fit(text);
}

type RelatedFields = Pick<ModelSummary, 'id' | 'name' | 'vendor' | 'active' | 'simulated'>;

/** A model's name without its host: "Gemma 4 26B on Cloudflare" → "Gemma 4 26B", "… via Kilo" likewise. */
export function baseModelName(name: string): string {
  return name.replace(/ (?:on|via) .+$/, '');
}

/**
 * Tracked models to link from a model page: the same model served by another host (same name once the
 * " on …" or " via …" suffix is dropped), then the rest of its maker's models. Real models never link to
 * simulated ones, or the reverse. Order is the order given.
 */
export function relatedModels<M extends RelatedFields>(current: RelatedFields, models: readonly M[]): { sameModel: M[]; sameVendor: M[] } {
  const base = baseModelName(current.name);
  const others = models.filter((m) => m.active && m.simulated === current.simulated && m.id !== current.id);
  const sameModel = others.filter((m) => baseModelName(m.name) === base);
  const sameVendor = others.filter((m) => m.vendor === current.vendor && !sameModel.includes(m));
  return { sameModel, sameVendor };
}

/** A change page's title, with no brand: "Gemini 3.5 Flash-Lite: quality dropped, 25 Dec 2026". */
export function changePageTitle(c: ChangeSummary): string {
  return `${labelledChangeTitle(c)}, ${formatDay(c.detectedDay)}`;
}

/** A model page's title, with no brand: "Gemini 3.5 Flash-Lite: daily API quality and speed". */
export function modelPageTitle(s: Pick<ModelSummary, 'name' | 'simulated'>): string {
  return `${labelledName(s.name, s.simulated)}: daily API quality and speed`;
}

/** A change page's description: the model's name, then the finding, so a result says which model it is. */
export function changePageDescription(c: ChangeSummary & { evidence?: ChangeEvidence }): string {
  return `${c.simulated ? SIMULATED : ''}${c.modelName}: ${describeChange(c, c.evidence)}`;
}
