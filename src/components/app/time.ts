/** Timestamps on the signed-in pages. Epoch ms in, UTC out, like every date on the site. */
import { io } from 'next/cache';
import { formatDay } from '../format';

/**
 * 1766239500000 → "20 Dec, 14:05 UTC": the short form, for chart axes where the year would crowd the
 * ticks. Everywhere else a date with a time is `formatDay(ms, { time: true })`: "20 Dec 2025, 14:05 UTC".
 */
export function formatStamp(ms: number): string {
  return formatDay(ms, { year: false, time: true });
}

/** "just now", "12 min ago", "3 h ago", "2 days ago"; future times as "in 12 min". */
export function formatRelative(ms: number, now: number): string {
  const diff = ms - now;
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60_000);
  if (minutes < 1) return diff > 0 ? 'in under a minute' : 'just now';
  const hours = Math.round(abs / 3_600_000);
  const days = Math.round(abs / 86_400_000);
  const span = minutes < 60 ? `${minutes} min` : hours < 48 ? `${hours} h` : `${days} days`;
  return diff > 0 ? `in ${span}` : `${span} ago`;
}

/**
 * The request's clock, for server components. `io()` tells Cache Components the value belongs to
 * the request, not the prerendered shell; and a server component renders once per request, so the
 * impurity the React lint rule guards against (a value changing between re-renders) cannot happen.
 */
export async function requestTime(): Promise<number> {
  await io();
  return Date.now();
}
