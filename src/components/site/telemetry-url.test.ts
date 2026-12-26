import { readdirSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from '@/proxy';
import { reportedUrl } from './telemetry-url';

const site = 'https://example.com';
const noSignals = { doNotTrack: null };

/** Every page in src/app as a path, with "x" for each dynamic segment: "/monitors/x/edit". */
const pages = readdirSync('src/app', { recursive: true, encoding: 'utf8' })
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) => `/${file.replace(/\/?page\.tsx$/, '').replace(/\([^)]+\)\//g, '').replace(/\[[^/]+\]/g, 'x')}`);

/** The proxy redirects a visitor with no session away from the signed-in area, and from nowhere else. */
const signedInOnly = (path: string) => proxy(new NextRequest(site + path)).headers.has('location');

describe('reportedUrl', () => {
  it('reports a public page without its query string or fragment', () => {
    expect(reportedUrl(`${site}/`, noSignals)).toBe(`${site}/`);
    expect(reportedUrl(`${site}/models/google/gemma?from=x#record`, noSignals)).toBe(`${site}/models/google/gemma`);
    expect(reportedUrl(`${site}/login?next=%2Fmonitors%2Fabc`, noSignals)).toBe(`${site}/login`);
  });

  it('reports nothing for the signed-in area and the emailed-link pages', () => {
    for (const path of ['/monitors', '/monitors/', '/monitors/abc?x=1', '/account', '/account#keys', '/reset-password?token=t', '/verify-email?token=t']) {
      expect(reportedUrl(site + path, noSignals), path).toBeNull();
    }
  });

  it('reports nothing for any page the proxy keeps for signed-in visitors', () => {
    const signedIn = pages.filter(signedInOnly);
    expect(signedIn).toEqual(expect.arrayContaining(['/account', '/monitors', '/monitors/new', '/monitors/x']));
    expect(signedIn.filter((path) => reportedUrl(site + path, noSignals) !== null)).toEqual([]);
  });

  it('leaves out a private page in any letter case', () => {
    for (const path of ['/Monitors/abc', '/ACCOUNT', '/Reset-Password?token=t']) {
      expect(reportedUrl(site + path, noSignals), path).toBeNull();
    }
  });

  it('still reports public pages whose names only start like a private one', () => {
    for (const path of ['/private-monitors', '/accounting', '/docs/monitors']) {
      expect(reportedUrl(site + path, noSignals), path).toBe(site + path);
    }
  });

  it('reports nothing when the browser asks not to be tracked', () => {
    expect(reportedUrl(`${site}/`, { doNotTrack: '1' })).toBeNull();
    expect(reportedUrl(`${site}/`, { doNotTrack: null, globalPrivacyControl: true })).toBeNull();
    expect(reportedUrl(`${site}/`, { doNotTrack: '0', globalPrivacyControl: false })).toBe(`${site}/`);
  });
});
