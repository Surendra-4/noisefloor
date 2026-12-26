import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { breadcrumbLd, JsonLd } from './JsonLd';

describe('JsonLd', () => {
  const hostile = '</script><script>alert(1)</script><!-- <SCRIPT> ]]> & " \u2028';

  it('text in the data cannot close the script block, open a comment in it or start another', () => {
    const data = breadcrumbLd([{ href: '/changes', label: hostile }], { label: hostile, path: '/x' });
    const html = renderToStaticMarkup(createElement(JsonLd, { data }));
    const [, body] = /^<script type="application\/ld\+json">(.*)<\/script>$/s.exec(html)!;
    expect(body).not.toContain('<');
    // Still the same data to whoever parses it.
    expect(JSON.parse(body)).toEqual(data);
  });

  it('is the only place that writes raw HTML; everything else goes through React, which escapes it', () => {
    const src = join(process.cwd(), 'src');
    const raw = readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !/\.test\.tsx?$/.test(f.name))
      .map((f) => join(f.parentPath, f.name))
      .filter((f) => /dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(src, f));
    expect(raw).toEqual(['components/read/JsonLd.tsx']);
  });
});
