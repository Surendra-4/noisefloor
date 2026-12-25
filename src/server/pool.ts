import { setTimeout as delay } from 'node:timers/promises';

/** Maps `fn` over `items` with at most `limit` calls in flight; results keep input order. Rejects with the first error. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

/**
 * A gate for an API with a requests-per-minute limit: each call resolves no sooner than `intervalMs`
 * after the one before it, in the order they ask, however many lanes are waiting.
 */
export function pacer(intervalMs: number, clock = { now: Date.now, sleep: (ms: number): Promise<unknown> => delay(ms) }): () => Promise<void> {
  let next = 0;
  return async () => {
    const now = clock.now();
    const slot = Math.max(now, next);
    next = slot + intervalMs;
    if (slot > now) await clock.sleep(slot - now);
  };
}
