import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SETTINGS = [
  'NEXT_PUBLIC_OPERATOR_NAME',
  'NEXT_PUBLIC_OPERATOR_URL',
  'NEXT_PUBLIC_REPO_URL',
  'NEXT_PUBLIC_ISSUES_URL',
  'NEXT_PUBLIC_CONTACT_EMAIL',
  'NEXT_PUBLIC_DATA_LICENCE_URL',
  'NEXT_PUBLIC_DATA_LICENCE_NAME',
];

/** The HTML with these settings; the site config reads the environment once, when it is loaded. */
async function render(what: 'about' | 'footer', env: Record<string, string> = {}): Promise<string> {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const component = what === 'about' ? (await import('./owner')).AboutOwner : (await import('@/components/site/SiteFooter')).IdentityLinks;
  return renderToStaticMarkup(createElement(component));
}

beforeEach(() => {
  for (const name of SETTINGS) vi.stubEnv(name, '');
});
afterEach(() => vi.unstubAllEnvs());

const HANDLE = { NEXT_PUBLIC_OPERATOR_NAME: 'a-handle', NEXT_PUBLIC_OPERATOR_URL: 'https://example.com/a-handle' };
const REPO = { NEXT_PUBLIC_REPO_URL: 'https://example.com/a-handle/project' };
const ISSUES = { NEXT_PUBLIC_ISSUES_URL: 'https://example.com/a-handle/project/issues' };
const LICENCE = { NEXT_PUBLIC_DATA_LICENCE_URL: 'https://example.com/licence', NEXT_PUBLIC_DATA_LICENCE_NAME: 'Example Licence 1.0' };

describe('the about page, on who runs the site', () => {
  it('says nothing when nothing is set', async () => {
    expect(await render('about')).toBe('');
  });

  it('names the operator, linked to their page, and the public source code', async () => {
    const html = await render('about', { ...HANDLE, ...REPO });
    expect(html).toContain('<h2 id="who-runs-it">Who runs it</h2>');
    expect(html).toContain('is run by <a href="https://example.com/a-handle">a-handle</a>.');
    expect(html).toContain('The <a href="https://example.com/a-handle/project">source code</a> is public');
  });

  it('names the operator without a link when they have no page', async () => {
    const html = await render('about', { NEXT_PUBLIC_OPERATOR_NAME: 'A. Person' });
    expect(html).toContain('is run by A. Person.');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('source code');
  });

  it('has no "Who runs it" heading over a paragraph that names nobody', async () => {
    expect(await render('about', REPO)).toBe('');
  });

  it('states the licence for the readings alone when there is no repository', async () => {
    const html = await render('about', LICENCE);
    expect(html).toContain('<h2 id="licence">Licence</h2>');
    expect(html).toContain('The published readings are released under <a href="https://example.com/licence">Example Licence 1.0</a>.');
    expect(html).not.toContain('source code');
    expect(html).not.toContain('either');
  });

  it('states the licence for the code too when the repository is public', async () => {
    const html = await render('about', { ...LICENCE, ...REPO, ...HANDLE });
    expect(html).toContain('The source code and the published readings are released under <a href="https://example.com/licence">Example Licence 1.0</a>.');
  });

  it('says "this licence" when the licence has no name', async () => {
    expect(await render('about', { NEXT_PUBLIC_DATA_LICENCE_URL: 'https://example.com/licence' })).toContain('<a href="https://example.com/licence">this licence</a>');
  });

  it('offers the issue tracker, and says that it is public, when there is no address', async () => {
    const html = await render('about', ISSUES);
    expect(html).toContain('<h2 id="contact">Contact</h2>');
    expect(html).toContain('<a href="https://example.com/a-handle/project/issues">public issue tracker</a>');
    expect(html).toContain('Anyone can read what is posted there');
  });

  it('prefers the address to the issue tracker', async () => {
    const html = await render('about', { ...ISSUES, NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    expect(html).toContain('mailto:hello@example.com');
    expect(html).not.toContain('issue tracker');
    expect(html.match(/id="contact"/g)).toHaveLength(1);
  });
});

describe("the footer's links under the name", () => {
  it('has only the change feed when nothing is set', async () => {
    const html = await render('footer');
    expect(html.match(/<li>/g)).toHaveLength(1);
    expect(html).toContain('href="/changes.xml"');
  });

  it('links the source code when the repository is public', async () => {
    expect(await render('footer', REPO)).toContain('<a href="https://example.com/a-handle/project">Source code</a>');
  });

  it('links to a contact section that the about page has', async () => {
    const footer = await render('footer', ISSUES);
    expect(footer).toContain('href="/about#contact"');
    expect(await render('about', ISSUES)).toContain('id="contact"');
  });

  it('shows the address itself when there is one', async () => {
    const html = await render('footer', { ...ISSUES, NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    expect(html).toContain('mailto:hello@example.com');
    expect(html).not.toContain('/about#contact');
  });
});
