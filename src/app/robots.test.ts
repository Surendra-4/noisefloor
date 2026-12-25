import { describe, expect, it } from 'vitest';
import robots from './robots';

describe('robots', () => {
  const rules = [robots().rules].flat();

  it('disallows only the operator endpoint, in every group', () => {
    for (const rule of rules) expect(rule.disallow).toEqual(['/api/revalidate']);
  });

  it('leaves the sign-in and account pages crawlable, so their noindex can be read', () => {
    const disallowed = rules.flatMap((r) => [r.disallow ?? []].flat());
    for (const path of ['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/monitors', '/account']) {
      expect(disallowed).not.toContain(path);
    }
  });

  it('allows everything else to every crawler and names the sitemap', () => {
    expect(rules.map((r) => r.allow)).toEqual(['/', '/']);
    expect(robots().sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
