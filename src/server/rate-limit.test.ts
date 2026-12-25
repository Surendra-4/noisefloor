import { describe, expect, test } from 'vitest';
import { createTestDb } from '@/db/testing';
import { clientIp, consumeRateLimit, rateLimitSubject } from './rate-limit';

describe('consumeRateLimit', async () => {
  const db = await createTestDb();
  const rule = { limit: 3, windowMs: 1000 };

  test('allows up to the limit within a window, then blocks', async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await consumeRateLimit(db, 'a', rule, 10_000 + i));
    expect(results).toEqual([true, true, true, false, false]);
  });

  test('a new window starts once the old one has passed', async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit(db, 'b', rule, 20_000);
    expect(await consumeRateLimit(db, 'b', rule, 20_999)).toBe(false);
    expect(await consumeRateLimit(db, 'b', rule, 21_000)).toBe(true);
    expect(await consumeRateLimit(db, 'b', rule, 21_001)).toBe(true);
    expect(await consumeRateLimit(db, 'b', rule, 21_002)).toBe(true);
    expect(await consumeRateLimit(db, 'b', rule, 21_003)).toBe(false);
  });

  test('keys are independent', async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit(db, 'c', rule, 30_000);
    expect(await consumeRateLimit(db, 'd', rule, 30_000)).toBe(true);
  });

  test('concurrent attempts are all counted', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => consumeRateLimit(db, 'e', rule, 40_000)));
    expect(results.filter(Boolean)).toHaveLength(3);
  });
});

describe('clientIp', () => {
  test('prefers x-real-ip, then the first x-forwarded-for entry', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }))).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1');
    expect(clientIp(new Headers())).toBe('unknown');
  });
});

describe('rateLimitSubject', () => {
  test.each([
    ['203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['::ffff:198.51.100.4', '198.51.100.4'],
    ['64:ff9b::198.51.100.4', '64:ff9b:0:0::/64'],
    ['', 'unknown'],
    ['not an ip', 'unknown'],
  ])('%s -> %s', (ip, subject) => expect(rateLimitSubject(ip)).toBe(subject));

  test('clientIp keys IPv6 clients on their /64', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '2001:db8:aa:bb:1::9' }))).toBe('2001:db8:aa:bb::/64');
  });
});
