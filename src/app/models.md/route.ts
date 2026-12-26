import { formatCount, formatDay, formatInterval, formatMs, formatPercent, formatTokensPerSecond } from '@/components/format';
import { providerLabel } from '@/components/models/ModelsTable';
import { indexedModels } from '@/components/models/reading';
import { STATUS_BADGES } from '@/components/StateBadge';
import { METRICS } from '@/config/metrics';
import { site } from '@/config/site';
import type { MetricPoint, ModelSummary } from '@/db/read-models';
import { loadSiteSummary } from '../_lib/data';
import { DASH, markdownTable, markdownTwin, READING_COLUMNS } from '../_lib/markdown';

/** A speed value, with its own day when it is not the pass rate's day, so the row never mixes days silently. */
function onDay(point: MetricPoint | null, day: string, format: (v: number) => string): string {
  if (!point) return DASH;
  return point.day === day ? format(point.value) : `${format(point.value)} (${formatDay(point.day)})`;
}

function cells(m: ModelSummary & { latest: { quality: MetricPoint } }, u: (path: string) => string): string[] {
  const q = m.latest.quality;
  return [
    m.name,
    m.vendor,
    providerLabel(m.provider),
    formatPercent(q.value),
    formatInterval('quality', q.ciLow, q.ciHigh),
    formatCount(q.n),
    formatDay(q.day),
    onDay(m.latest.ttft, q.day, formatMs),
    onDay(m.latest.tps, q.day, formatTokensPerSecond),
    STATUS_BADGES[m.status].word,
    u(`/models/${m.id}`),
    u(`/api/v1/models/${m.id}`),
  ];
}

/**
 * GET /models.md: the latest reading of every model that has one, as one Markdown table for agents and
 * scripts. The HTML page `/models` is the canonical page; this repeats its numbers in about a kilobyte.
 */
export async function GET() {
  const summary = await loadSiteSummary();
  const u = (path: string) => `${site.url}${path}`;
  const models = indexedModels(summary.models);
  const intro = summary.lastRunDay
    ? `The latest daily reading of each model API that ${site.name} tracks, from the run on ${formatDay(summary.lastRunDay)}.`
    : `The latest daily reading of each model API that ${site.name} tracks. No run has completed yet.`;
  const table =
    models.length > 0
      ? markdownTable(
          READING_COLUMNS,
          models.map((m) => cells(m, u)),
        )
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
  return markdownTwin(body, '/models');
}
