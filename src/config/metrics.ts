/**
 * The metrics the site tracks per model. One definition, read by the pipeline that writes
 * `daily_metrics` and by every page that formats a value.
 */

export const METRIC_KEYS = ['quality', 'refusal', 'ttft', 'tps', 'output_tokens', 'cost', 'error_rate'] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

/** Per-category quality is stored as `quality.<category>`; charted, never alarmed. */
export const categoryMetric = (category: string) => `quality.${category}`;

export interface MetricInfo {
  key: MetricKey;
  label: string;
  /** One plain sentence on what is measured, for chart captions. */
  description: string;
  /**
   * share: a fraction 0..1 shown as a percentage, differences shown in points.
   * ms / tokens_per_s / tokens / usd_per_1k: natural units, differences shown as a percentage.
   */
  unit: 'share' | 'ms' | 'tokens_per_s' | 'tokens' | 'usd_per_1k';
  /** Which direction is good for a user of the model; `neutral` when a change is only a change. */
  better: 'higher' | 'lower' | 'neutral';
  /** rate: built from per-item pass/fail counts. scalar: one summary number per day, compared on a log scale. */
  kind: 'rate' | 'scalar' | 'derived';
}

export const METRICS: Record<MetricKey, MetricInfo> = {
  quality: {
    key: 'quality',
    label: 'Quality',
    description: 'Share of answers that pass their checks, with every question weighted equally.',
    unit: 'share',
    better: 'higher',
    kind: 'rate',
  },
  refusal: {
    key: 'refusal',
    label: 'Refusals',
    description: 'Share of harmless but sensitive-sounding requests that the model declines to answer.',
    unit: 'share',
    better: 'lower',
    kind: 'rate',
  },
  ttft: {
    key: 'ttft',
    label: 'Time to first token',
    description: 'Median time from sending a request to the first streamed token.',
    unit: 'ms',
    better: 'lower',
    kind: 'scalar',
  },
  tps: {
    key: 'tps',
    label: 'Output speed',
    description: 'Median output tokens per second once the answer starts streaming.',
    unit: 'tokens_per_s',
    better: 'higher',
    kind: 'scalar',
  },
  output_tokens: {
    key: 'output_tokens',
    label: 'Output length',
    description: 'Typical billed output tokens per answer to the fixed questions, reasoning tokens included.',
    unit: 'tokens',
    better: 'neutral',
    kind: 'scalar',
  },
  cost: {
    key: 'cost',
    label: 'Cost',
    description: 'List-price cost of 1,000 answers, from measured token counts.',
    unit: 'usd_per_1k',
    better: 'lower',
    kind: 'derived',
  },
  error_rate: {
    key: 'error_rate',
    label: 'API errors',
    description: 'Share of requests that failed after retries. Errors are excluded from every other metric.',
    unit: 'share',
    better: 'lower',
    kind: 'derived',
  },
};
