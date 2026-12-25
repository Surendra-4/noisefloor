import { describe, expect, it } from 'vitest';
import { site } from '@/config/site';
import { GET } from './route';

describe('GET /pricing.md', () => {
  it('names the pricing page as its canonical and opens with a plain heading', async () => {
    const res = GET();
    expect(res.headers.get('link')).toBe(`<${site.url}/pricing>; rel="canonical"`);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const [heading] = (await res.text()).split('\n');
    expect(heading).toBe(`# ${site.name} pricing`);
  });
});
