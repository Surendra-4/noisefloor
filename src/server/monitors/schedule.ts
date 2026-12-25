const HOUR_MS = 3_600_000;
const INTERVAL_MS = { hourly: HOUR_MS, daily: 24 * HOUR_MS } as const;

/**
 * The first slot after `now` on the grid `anchor + n × interval`; null for manual monitors.
 * Slots stay on the grid however late the worker runs, so a monitor checked every 15 minutes
 * runs hourly rather than drifting to every 75 minutes, and missed slots are skipped, not queued.
 */
export function nextRunAt(schedule: 'hourly' | 'daily' | 'manual', anchor: Date, now: Date): Date | null {
  if (schedule === 'manual') return null;
  const interval = INTERVAL_MS[schedule];
  const slots = Math.floor((now.getTime() - anchor.getTime()) / interval) + 1;
  return new Date(anchor.getTime() + slots * interval);
}
