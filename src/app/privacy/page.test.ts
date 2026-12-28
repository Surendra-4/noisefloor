import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The page's HTML with these settings; the site config reads the environment once, when it is loaded. */
async function render(page: 'privacy' | 'terms', env: Record<string, string> = {}): Promise<string> {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const { default: Page } = (page === 'privacy' ? await import('./page') : await import('../terms/page')) as { default: ComponentType };
  return renderToStaticMarkup(createElement(Page));
}

const matches = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((m) => m[1]);

beforeEach(() => {
  vi.resetModules();
  for (const name of ['NEXT_PUBLIC_OPERATOR_NAME', 'NEXT_PUBLIC_CONTACT_EMAIL', 'NEXT_PUBLIC_ISSUES_URL', 'NEXT_PUBLIC_DATA_LICENCE_URL', 'NEXT_PUBLIC_DATA_LICENCE_NAME']) {
    vi.stubEnv(name, '');
  }
});
afterEach(() => vi.unstubAllEnvs());

describe.each(['privacy', 'terms'] as const)('the %s page', (page) => {
  it('leaves out who runs the site, and the contact section, when neither is configured', async () => {
    const html = await render(page);
    expect(html).not.toContain('is run by');
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain('#contact');
  });

  it('names the operator, with no contact section, when there is no contact address', async () => {
    const html = await render(page, { NEXT_PUBLIC_OPERATOR_NAME: 'A. Person' });
    expect(html).toContain('is run by A. Person.');
    expect(html).not.toContain('id="contact"');
    expect(html).not.toContain('#contact');
  });

  it('has a contact section when there is an address, with or without an operator name', async () => {
    const html = await render(page, { NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    expect(html).toContain('id="contact"');
    expect(html).toContain('Write to <a href="mailto:hello@example.com">hello@example.com</a>');
    expect(html).not.toContain('is run by');

    vi.resetModules();
    const named = await render(page, { NEXT_PUBLIC_OPERATOR_NAME: 'A. Person', NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    expect(named).toContain('id="contact"');
    expect(named).toContain('is run by A. Person.');
  });

  it('offers the public issue tracker, and says that it is public, when there is no contact address', async () => {
    const html = await render(page, { NEXT_PUBLIC_ISSUES_URL: 'https://example.com/project/issues' });
    expect(html).toContain('id="contact"');
    expect(html).toContain('<a href="https://example.com/project/issues">public issue tracker</a>');
    expect(html).toContain('Anyone can read what is posted there');
    expect(html).not.toContain('mailto:');
    // Every link in the contents still has its section.
    expect(new Set(matches(html, /href="#([^"]+)"/g))).toEqual(new Set(matches(html, /<h2 id="([^"]+)"/g)));
  });

  it('prefers the contact address to the issue tracker when both are set', async () => {
    const html = await render(page, { NEXT_PUBLIC_ISSUES_URL: 'https://example.com/project/issues', NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    expect(html).toContain('mailto:hello@example.com');
    expect(html).not.toContain('example.com/project/issues');
    expect(matches(html, /<h2 id="(contact)"/g)).toHaveLength(1);
  });

  it('has a section for every entry in its contents', async () => {
    const html = await render(page, { NEXT_PUBLIC_CONTACT_EMAIL: 'hello@example.com' });
    const targets = matches(html, /href="#([^"]+)"/g);
    expect(targets.length).toBeGreaterThan(0);
    const ids = matches(html, /<h2 id="([^"]+)"/g);
    expect(new Set(targets)).toEqual(new Set(ids));
  });
});

it('the terms link to sections the privacy policy has', async () => {
  const targets = matches(await render('terms'), /href="\/privacy#([^"]+)"/g);
  const policy = await render('privacy');
  expect(targets.length).toBeGreaterThan(0);
  for (const id of targets) expect(policy).toContain(`id="${id}"`);
});

it('the terms name a data licence only when one is configured', async () => {
  expect(await render('terms')).not.toContain('licence');
  vi.resetModules();
  expect(await render('terms', { NEXT_PUBLIC_DATA_LICENCE_URL: 'https://example.com/licence' })).toContain('<a href="https://example.com/licence">this licence</a>');
  vi.resetModules();
  const named = await render('terms', { NEXT_PUBLIC_DATA_LICENCE_URL: 'https://example.com/licence', NEXT_PUBLIC_DATA_LICENCE_NAME: 'Example Licence 1.0' });
  expect(named).toContain('The published readings are released under <a href="https://example.com/licence">Example Licence 1.0</a>.');
  // Welcoming programs must not read as permission to reuse.
  expect(named).toContain('Reading them is not permission to reuse them');
});

it('the privacy policy does not promise a private route that does not exist', async () => {
  const html = await render('privacy', { NEXT_PUBLIC_ISSUES_URL: 'https://example.com/project/issues' });
  expect(html).toContain('There is no private way to ask for a copy of your data');
  expect(html).not.toContain('You do not need to write to anyone');
});
