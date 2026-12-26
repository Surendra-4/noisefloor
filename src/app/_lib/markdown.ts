/** What the Markdown twins share (/models.md, /models/{id}/latest.md, /pricing.md): tables and the response. */
import { site } from '@/config/site';

export const DASH = '–';

/** The columns of a model's latest reading. */
export const READING_COLUMNS = [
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
const row = (cells: readonly string[]) => `| ${cells.map(cell).join(' | ')} |`;

export function markdownTable(columns: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  return [columns, columns.map(() => '---'), ...rows].map(row).join('\n');
}

/** The HTML page at `path` is the one to index; its twin repeats it for agents and scripts. */
export function markdownTwin(body: string, path: string): Response {
  return new Response(body, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', Link: `<${site.url}${path}>; rel="canonical"` },
  });
}
