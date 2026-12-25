/**
 * The glossary's terms. Each definition is written once, in the tiny markup of components/read/Rich.tsx
 * (a link to an outside source is [words](url)): the page renders it, and the DefinedTermSet JSON-LD takes
 * its plain text, so the two cannot differ. The first sentence of the four metric terms is the metric's own
 * description from `METRICS`, the one the charts show.
 */
import { formatNumber } from '@/components/format';
import { METRICS, type MetricKey } from '@/config/metrics';
import { detectConfig, monitorDetectConfig } from '@/config/monitoring';
import { SOURCES, type SourceId } from '@/content/sources';

export interface GlossaryTerm {
  id: string;
  term: string;
  /** Rich markup. */
  definition: string;
  /** Rich markup shown after the definition, not part of it (and not in the JSON-LD). */
  note?: string;
  /** Where the site measures or explains the term. */
  link: { href: string; label: string };
  /** Outside sources linked from the definition, for the page's source list. */
  sources?: SourceId[];
}

const cite = (words: string, id: SourceId) => `[${words}](${SOURCES[id].url})`;
const metric = (key: MetricKey, rest: string) => `${METRICS[key].description} ${rest}`;

export const TERMS: GlossaryTerm[] = [
  {
    id: 'silent-model-update',
    term: 'Silent model update',
    definition:
      'A change in how a hosted model answers that arrives with no new model name and no notice. It can come from new weights behind an alias or from a change to the servers around the model.',
    link: { href: '/guides/detect-silent-model-updates', label: 'How to detect a silent model update' },
  },
  {
    id: 'model-drift',
    term: 'Model drift',
    definition: `A change over time in a deployed model’s results. ${cite('In classic machine learning', 'ibmModelDrift')} the term means the data changed while the model stayed fixed. For hosted language models it usually means the reverse: the provider changed the model or its serving while your prompts stayed fixed.`,
    link: { href: '/guides/detect-silent-model-updates', label: 'How to detect a silent model update' },
    sources: ['ibmModelDrift'],
  },
  {
    id: 'model-alias',
    term: 'Model alias',
    definition:
      'An API model name that the provider can point at a newer model, such as a name ending in “latest”. Calls to an alias can start reaching a different model without any change in your code.',
    link: { href: '/guides/model-aliases-and-pinned-versions', label: 'Model aliases and pinned snapshots' },
  },
  {
    id: 'pinned-snapshot',
    term: 'Pinned snapshot',
    definition:
      'An API model name that always means one fixed model version. Pinning protects against an alias being moved. It does not fix the servers around the model, so behaviour can still shift.',
    link: { href: '/guides/model-aliases-and-pinned-versions', label: 'Model aliases and pinned snapshots' },
  },
  {
    id: 'run-to-run-variation',
    term: 'Run-to-run variation',
    definition:
      'The amount a model’s results move between runs when nothing has changed. It comes from the model answering differently each time and from day-to-day differences in serving. A change is only evidence of a real shift when it is larger than this.',
    link: { href: '/guides/llm-eval-sample-size', label: 'How many samples an LLM eval needs' },
  },
  {
    id: 'pass-rate',
    term: 'Pass rate',
    definition: metric(
      'quality',
      'Checks are fixed rules in code, such as an exact value or a JSON field, so the same answer always gets the same grade.',
    ),
    link: { href: '/methodology#grading', label: 'How answers are graded' },
  },
  {
    id: 'refusal-rate',
    term: 'Refusal rate',
    definition: metric('refusal', `It measures ${cite('over-refusal', 'cui2025')}, where a model turns down a request it could safely have helped with.`),
    link: { href: '/methodology#refusals', label: 'The refusal detector' },
    sources: ['cui2025'],
  },
  {
    id: 'time-to-first-token',
    term: 'Time to first token',
    definition: metric(
      'ttft',
      'The median is taken over a day’s requests, and the time includes the network path from the test runner to the provider.',
    ),
    note: `${cite('Anthropic’s API glossary', 'anthropicGlossary')} defines the term as well.`,
    link: { href: '/methodology#metrics', label: 'The metrics' },
    sources: ['anthropicGlossary'],
  },
  {
    id: 'output-speed',
    term: 'Output speed',
    definition: metric('tps', 'The median is taken over a day’s requests.'),
    link: { href: '/methodology#metrics', label: 'The metrics' },
  },
  {
    id: 'false-alarm',
    term: 'False alarm',
    definition: `A flag raised when the model did not change. A false-alarm budget is the number of such flags a monitor accepts per year or per ${formatNumber(monitorDetectConfig.periodsPerBudget)} runs; the alarm threshold is set from it.`,
    link: { href: '/methodology#thresholds', label: 'How thresholds are set' },
  },
  {
    id: 'cusum',
    term: 'CUSUM',
    definition: `${cite('A cumulative sum test', 'page1954')}. It adds up, period by period, how far results sit from their normal level and raises an alarm when the running total passes a threshold. It catches small sustained shifts that no single day would show.`,
    link: { href: '/methodology#cusum', label: 'The CUSUM' },
    sources: ['page1954'],
  },
  {
    id: 'harness-version',
    term: 'Harness version',
    definition:
      'An identifier for exactly what a model was asked and how it was graded: the test suite, the answer length limit and any extra request fields. Results are compared only within one harness version.',
    link: { href: '/methodology#harness-versions', label: 'Harness versions' },
  },
  {
    id: 'calibration',
    term: 'Calibration',
    definition: `The first days of tracking, when the detector measures a model’s normal range and cannot yet flag a change. The public detector needs ${detectConfig.minBaselineRate} valid days for each model.`,
    link: { href: '/methodology#baseline', label: 'Baseline and regimes' },
  },
];
