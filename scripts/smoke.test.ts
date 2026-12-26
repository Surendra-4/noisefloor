import { describe, expect, it } from 'vitest';
import { site } from '../src/config/site';
import { pageProblems, robotsBlocksSite, shareImage, SITE_NAME, sitemapUrls } from './smoke';

const URL_ = 'https://example.com/models/a';

function page({
  title = '<title>Model A</title>',
  description = '<meta name="description" content="What it does"/>',
  canonical = `<link rel="canonical" href="${URL_}"/>`,
  head = '',
  body = '',
  jsonLd = '{"@context":"https://schema.org","@type":"Dataset"}',
} = {}) {
  return `<!DOCTYPE html><html><head><meta charSet="utf-8"/>${title}${description}${canonical}${head}</head>
    <body><svg><title>A chart</title></svg><script type="application/ld+json">${jsonLd}</script>${body}</body></html>`;
}

it('looks for the name the site uses', () => {
  expect(SITE_NAME).toBe(site.name);
});

describe('sitemapUrls', () => {
  const xml = (entries: string) => `<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>\n`;

  it('lists the addresses', () => {
    expect(sitemapUrls(xml('<url><loc>https://example.com/</loc><priority>1</priority></url>\n<url>\n<loc> https://example.com/a?b=1&amp;c=2 </loc></url>'))).toEqual([
      'https://example.com/',
      'https://example.com/a?b=1&c=2',
    ]);
  });

  it('refuses anything that is not a complete sitemap', () => {
    expect(() => sitemapUrls('<html><body>Error</body></html>')).toThrow(/urlset/);
    expect(() => sitemapUrls(xml('<url><loc>https://example.com/</loc></url>').slice(0, -12))).toThrow(/urlset/);
    expect(() => sitemapUrls(xml(''))).toThrow(/no pages/);
    expect(() => sitemapUrls(xml('<url><priority>1</priority></url>'))).toThrow(/0 addresses/);
    expect(() => sitemapUrls(xml('<url><loc>/relative</loc></url>'))).toThrow();
  });
});

describe('robotsBlocksSite', () => {
  it('sees a rule for the whole site, and only that', () => {
    expect(robotsBlocksSite('User-Agent: *\nAllow: /\nDisallow: /api/revalidate\n')).toBe(false);
    expect(robotsBlocksSite('User-Agent: *\nDisallow:\n')).toBe(false);
    expect(robotsBlocksSite('User-Agent: *\nDisallow: /\n')).toBe(true);
    expect(robotsBlocksSite('User-agent: Googlebot\r\ndisallow: /* # closed\r\n')).toBe(true);
  });
});

describe('pageProblems', () => {
  it('finds nothing wrong with a good page', () => {
    expect(pageProblems(page(), URL_)).toEqual([]);
  });

  it('treats the home address with and without its slash as the same', () => {
    expect(pageProblems(page({ canonical: '<link href="https://example.com" rel="canonical"/>' }), 'https://example.com/')).toEqual([]);
  });

  it.each([
    [{ title: '' }, 'no title'],
    [{ title: '<title> </title>' }, 'no title'],
    [{ description: '<meta name="description" content=""/>' }, 'no meta description'],
    [{ canonical: '' }, '0 canonical links'],
    [{ canonical: '<link rel="canonical" href="https://example.com/"/>' }, 'canonical link is https://example.com/'],
    [{ canonical: '<link rel="canonical" href="/models/a"/>' }, 'canonical link is /models/a'],
    [{ head: '<meta name="robots" content="noindex, follow"/>' }, 'noindex'],
    [{ body: '<meta name="robots" content="noindex"/>' }, 'noindex'],
    [{ jsonLd: '{"@context":"https://schema.org",' }, 'a JSON-LD block does not parse'],
    [{ jsonLd: '{"@type":"Dataset"}' }, 'no JSON-LD block with @context and @type'],
  ])('%j: %s', (change, problem) => {
    expect(pageProblems(page(change), URL_)).toContain(problem);
  });

  it('accepts a graph whose members all have a type', () => {
    expect(pageProblems(page({ jsonLd: '{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":"Organization"}]}' }), URL_)).toEqual([]);
    expect(pageProblems(page({ jsonLd: '{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{}]}' }), URL_)).toHaveLength(1);
  });

  it('is not misled by text inside a script', () => {
    expect(pageProblems(page({ title: '<script>const t = "<title>Not this</title>"</script>' }), URL_)).toEqual(['no title']);
  });
});

it('reads the share image address, entities decoded', () => {
  expect(shareImage(page({ head: '<meta property="og:image" content="https://example.com/og?a=1&amp;b=2"/>' }))).toBe('https://example.com/og?a=1&b=2');
  expect(shareImage(page())).toBeUndefined();
});
