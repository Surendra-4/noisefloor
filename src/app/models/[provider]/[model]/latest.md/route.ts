import { formatCount, formatDay, formatInterval, formatMs, formatPercent, formatTokensPerSecond } from '@/components/format';
import { servedBy } from '@/components/models/ModelsTable';
import { isPublishable, readingSentence } from '@/components/models/reading';
import { STATUS_BADGES } from '@/components/StateBadge';
import { site } from '@/config/site';
import type { MetricPoint } from '@/db/read-models';
import { loadModelDetail } from '../../../../_lib/data';

/** Days in the history table, newest first. */
const DAYS = 30;

const DASH = '–';

const row = (cells: string[]) => `| ${cells.join(' | ')} |`;

/**
 * GET /models/{provider}/{model}/latest.md: one model's reading as plain Markdown, for agents and scripts:
 * the model page's dated sentence, the current row, and up to 30 days of pass rate, time to first token and
 * output speed. A few KB where the HTML page is several hundred. 404 for an unknown model and for one with no
 * reading to publish (no scored answer yet, or simulated). The `Link` header names the HTML page as canonical.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ provider: string; model: string }> }) {
  const { provider, model } = await params;
  const detail = await loadModelDetail(`${provider}/${model}`);
  const q = detail?.summary.latest.quality;
  if (!detail || !q || !isPublishable(detail.summary)) {
    return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const s = detail.summary;
  const page = `${site.url}/models/${s.id}`;
  const json = `${site.url}/api/v1/models/${s.id}`;
  const host = servedBy(s);
  // Speed in the current row only when measured on the pass rate's day, so the row is one day's reading.
  const sameDay = (p: MetricPoint | null) => (p && p.day === q.day ? p : null);
  const ttft = sameDay(s.latest.ttft);
  const tps = sameDay(s.latest.tps);
  const status = s.active ? STATUS_BADGES[s.status].word : 'No longer tracked';
  const lead =
    readingSentence(detail, site.name) ?? `${s.name} is no longer tracked. Its last run was on ${formatDay(s.lastDay)}.`;

  // Every day with any of the three readings, newest first.
  const byDay = (points: MetricPoint[]) => new Map(points.map((p) => [p.day, p]));
  const quality = byDay(detail.series.quality);
  const first = byDay(detail.series.ttft);
  const speed = byDay(detail.series.tps);
  const days = [...new Set([...quality.keys(), ...first.keys(), ...speed.keys()])].sort().reverse().slice(0, DAYS);

  const body = `# ${s.name}: daily API quality and speed

${lead}

Made by ${s.vendor}${host ? `, served by ${host}` : ''}. API model id \`${s.apiModel}\`, ${s.pinned ? 'a pinned snapshot' : 'a moving alias the provider can point at a new model'}. Harness version \`${detail.suiteVersion}\`. Pass rate is the share of scored answers that passed their checks; failed API calls are never counted as answers. Time to first token and output speed are daily medians.

## Latest reading

${row(['Model', 'Maker', 'Served by', 'Pass rate', '95% interval', 'Scored answers', 'Day', 'Time to first token', 'Output speed', 'Status', 'Page', 'JSON'])}
${row(Array(12).fill('---'))}
${row([
  s.name,
  s.vendor,
  host ?? s.vendor,
  formatPercent(q.value),
  formatInterval('quality', q.ciLow, q.ciHigh),
  formatCount(q.n),
  formatDay(q.day),
  ttft ? formatMs(ttft.value) : DASH,
  tps ? formatTokensPerSecond(tps.value) : DASH,
  status,
  `[page](${page})`,
  `[JSON](${json})`,
])}

## Last ${days.length === 1 ? 'day' : `${days.length} days`}

Newest first. A dash means no valid reading of that metric on that day.

${row(['Day', 'Pass rate', '95% interval', 'Scored answers', 'Time to first token', 'Output speed'])}
${row(Array(6).fill('---'))}
${days
  .map((day) => {
    const dq = quality.get(day);
    return row([
      formatDay(day),
      formatPercent(dq?.value),
      formatInterval('quality', dq?.ciLow, dq?.ciHigh),
      formatCount(dq?.n),
      formatMs(first.get(day)?.value),
      formatTokensPerSecond(speed.get(day)?.value),
    ]);
  })
  .join('\n')}

Full daily series and flagged changes: ${json}. Method: ${site.url}/methodology.
`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: `<${page}>; rel="canonical"`,
    },
  });
}
