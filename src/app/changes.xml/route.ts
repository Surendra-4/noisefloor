import { describeChange, labelledChangeTitle } from '@/components/changes/describe';
import { site } from '@/config/site';
import { loadChanges, loadSiteSummary } from '../_lib/data';

/** Entries in the feed; the full record is on /changes and in the API. */
const ENTRIES = 50;

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const stamp = (day: string) => `${day}T00:00:00Z`;

/** GET /changes.xml: an Atom feed of flagged changes, newest first. */
export async function GET() {
  const [all, { lastRunDay }] = await Promise.all([loadChanges(), loadSiteSummary()]);
  const changes = all.slice(0, ENTRIES);
  // Atom requires a date: the newest entry, else the last run, else now (an empty feed before any run).
  const day = changes[0]?.detectedDay ?? lastRunDay;
  const updated = day ? stamp(day) : new Date().toISOString();

  const entries = changes.map((c) => {
    const url = `${site.url}/changes/${c.id}`;
    const summary = `${c.simulated ? 'Simulated model. ' : ''}${describeChange(c)}`;
    return `  <entry>
    <id>${escape(url)}</id>
    <title>${escape(labelledChangeTitle(c))}</title>
    <link rel="alternate" type="text/html" href="${escape(url)}"/>
    <published>${stamp(c.detectedDay)}</published>
    <updated>${stamp(c.detectedDay)}</updated>
    <category term="${c.kind}"/>
    <summary>${escape(summary)}</summary>
  </entry>`;
  });

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escape(`${site.url}/changes`)}</id>
  <title>${escape(`${site.name}: flagged changes in AI models`)}</title>
  <subtitle>${escape(site.description)}</subtitle>
  <link rel="self" type="application/atom+xml" href="${escape(`${site.url}/changes.xml`)}"/>
  <link rel="alternate" type="text/html" href="${escape(`${site.url}/changes`)}"/>
  <author><name>${escape(site.name)}</name></author>
  <updated>${updated}</updated>
${entries.join('\n')}
</feed>
`;
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
