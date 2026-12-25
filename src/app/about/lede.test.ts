import { describe, expect, it } from 'vitest';
import { site } from '@/config/site';
import { aboutLede } from './lede';

describe('aboutLede', () => {
  it('states the suite size, the model count and the first day', () => {
    expect(aboutLede({ items: 144, models: 13, since: '2026-12-24' })).toBe(
      `${site.name} is a daily test of AI model APIs. It sends the same 144 questions to 13 model APIs once a day, grades the answers with fixed rules, and publishes every result. Tracking began on 24 Dec 2026.`,
    );
  });

  it('leaves the date out before the first real run', () => {
    const lede = aboutLede({ items: 144, models: 1, since: null });
    expect(lede).toContain('to 1 model API once a day');
    expect(lede).not.toContain('Tracking began');
  });
});
