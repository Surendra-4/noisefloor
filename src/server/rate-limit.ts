import 'server-only';
import { isIP } from 'node:net';
import { sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { rateLimits } from '@/db/schema';

export interface RateLimit {
  limit: number;
  windowMs: number;
}

/**
 * Counts one attempt against `key` in a fixed window and reports whether it is within the limit.
 * One upsert, so concurrent requests cannot both read a stale count.
 */
export async function consumeRateLimit(db: Db, key: string, { limit, windowMs }: RateLimit, now = Date.now()): Promise<boolean> {
  const expired = sql`${rateLimits.windowStart} <= ${now - windowMs}`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart: new Date(now), count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      // SQLite evaluates every SET expression against the old row, so both CASEs see the same window.
      set: {
        count: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        windowStart: sql`CASE WHEN ${expired} THEN ${now} ELSE ${rateLimits.windowStart} END`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count <= limit;
}

/**
 * The client to rate-limit by: its IPv4 address, or its IPv6 /64, since one subscriber is normally
 * given a whole /64 and could otherwise rotate through endless fresh addresses.
 *
 * Assumes deployment on Vercel: its edge overwrites `x-real-ip` and `x-forwarded-for` with the
 * connecting address, so a client cannot spoof them. Behind any other proxy, make sure it does the
 * same, or these headers are attacker-controlled and the per-IP limit can be dodged.
 */
export function clientIp(headers: Headers): string {
  const ip = headers.get('x-real-ip')?.trim() || headers.get('x-forwarded-for')?.split(',')[0].trim() || '';
  return rateLimitSubject(ip);
}

export function rateLimitSubject(ip: string): string {
  const address = ip.replace(/%.*$/, ''); // drop an IPv6 zone id
  const family = isIP(address);
  if (family === 4) return address;
  if (family !== 6) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  return `${expandIpv6(address).slice(0, 4).join(':')}::/64`;
}

/** The eight hextets of a valid IPv6 address, without leading zeros. */
function expandIpv6(address: string): string[] {
  const toHextets = (part: string) =>
    part
      .split(':')
      .filter(Boolean)
      .flatMap((h) => (h.includes('.') ? dottedToHextets(h) : [h]));
  const [head, tail = ''] = address.split('::');
  const left = toHextets(head);
  const right = address.includes('::') ? toHextets(tail) : [];
  const zeros = Array<string>(8 - left.length - right.length).fill('0');
  return [...left, ...zeros, ...right].map((h) => parseInt(h, 16).toString(16));
}

function dottedToHextets(dotted: string): string[] {
  const [a, b, c, d] = dotted.split('.').map(Number);
  return [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
}
