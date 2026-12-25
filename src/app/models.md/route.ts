import { formatCount, formatDay, formatInterval, formatMs, formatPercent, formatTokensPerSecond } from '@/components/format';
import { STATUS_BADGES } from '@/components/StateBadge';
import { METRICS } from '@/config/metrics';
import { PROVIDERS } from '@/core/providers/registry';
import type { ProviderId } from '@/core/types';
import { site } from '@/config/site';
import type { MetricPoint, ModelSummary } from '@/db/read-models';
import { loadSiteSummary } from '../_lib/data';

const DASH = '–';
const COLUMNS = [
  'Model',
  'Maker',
  'Served by',
  'Pass rate',
  '95% interval',
  'Scored answers',
  'Day',
  'Time to first token',
  'Output speed',
  'Status',
  'Page',
  'JSON',
];

/** A table cell: no pipe or line break can end it early. */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim() || DASH;

/** A speed value, with its own day when it is not the pass rate's day, so the row never mixes days silently. */
function onDay(point: MetricPoint | null, day: string, format: (v: number) => string): string {
  if (!point) return DASH;
  return point.day === day ? format(point.value) : `${format(point.value)} (${formatDay(point.day)})`;
}

function row(m: ModelSummary & { latest: { quality: MetricPoint } }, u: (path: string) => string): string {
  const q = m.latest.quality;
  return `| ${[
    m.name,
    m.vendor,
    PROVIDERS[m.provider as ProviderId]?.label ?? m.provider,
    formatPercent(q.value),
    formatInterval('quality', q.ciLow, q.ciHigh),
    formatCount(q.n),
    formatDay(q.day),
    onDay(m.latest.ttft, q.day, formatMs),
    onDay(m.latest.tps, q.day, formatTokensPerSecond),
    STATUS_BADGES[m.status].word,
    u(`/models/${m.id}`),
    u(`/api/v1/models/${m.id}`),
  ]
    .map(cell)
    .join(' | ')} |`;
}

/**
 * GET /models.md: the latest reading of every model that has one, as one Markdown table for agents and
 * scripts. The HTML page `/models` is the canonical page; this repeats its numbers in about a kilobyte.
 */
export async function GET() {
  const summary = await loadSiteSummary();
  const u = (path: string) => `${site.url}${path}`;
  // The model pages that may be indexed (the model page's own rule): tracked, real, with a scored reading.
  const models = summary.models.filter(
    (m): m is ModelSummary & { latest: { quality: MetricPoint } } => m.active && !m.simulated && m.latest.quality != null,
  );
  const intro = summary.lastRunDay
    ? `The latest daily reading of each model API that ${site.name} tracks, from the run on ${formatDay(summary.lastRunDay)}.`
    : `The latest daily reading of each model API that ${site.name} tracks. No run has completed yet.`;
  const table =
    models.length > 0
      ? [`| ${COLUMNS.join(' | ')} |`, `| ${COLUMNS.map(() => '---').join(' | ')} |`, ...models.map((m) => row(m, u))].join('\n')
      : 'No model has a scored reading yet.';
  const body = `# ${site.name} model readings

${intro}

${table}

- Pass rate: ${METRICS.quality.description}
- Time to first token: ${METRICS.ttft.description}
- Output speed: ${METRICS.tps.description}
- API errors: ${METRICS.error_rate.description}
- Method: ${u('/methodology')}
- JSON for every model: ${u('/api/v1/models')}
`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // The HTML page is the one to index; this file repeats its numbers for agents and scripts.
      Link: `<${u('/models')}>; rel="canonical"`,
    },
  });
}
