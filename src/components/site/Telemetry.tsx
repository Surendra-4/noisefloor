'use client';

import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { reportedUrl } from './telemetry-url';

/** Runs in the browser before every report; null drops it. */
function beforeSend<E extends { url: string }>(event: E): E | null {
  const url = reportedUrl(event.url, navigator);
  return url === null ? null : { ...event, url };
}

/**
 * Page views (Vercel Web Analytics) and page speed (Vercel Speed Insights), for public pages only. A client
 * component because functions cannot be passed from the layout. Both components read the path and wrap
 * themselves in Suspense, which Cache Components requires. Their scripts and reports use this origin.
 */
export function Telemetry() {
  return (
    <>
      <Analytics beforeSend={beforeSend} />
      <SpeedInsights beforeSend={beforeSend} />
    </>
  );
}
