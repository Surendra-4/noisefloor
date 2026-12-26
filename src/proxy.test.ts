import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';
import { SESSION_COOKIE } from './server/auth/cookie';

const visit = (path: string, init?: { method?: string; cookie?: string; dest?: string }) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      method: init?.method ?? 'GET',
      headers: { ...(init?.cookie ? { cookie: init.cookie } : {}), ...(init?.dest ? { 'sec-fetch-dest': init.dest } : {}) },
    }),
  );

const target = (response: Response) => {
  const location = response.headers.get('location');
  if (!location) return null;
  const url = new URL(location);
  return url.pathname + url.search;
};

describe('proxy', () => {
  it('sends a signed-out visit to /monitors to the public page about private monitors', () => {
    const response = visit('/monitors');
    expect(response.status).toBe(307);
    expect(target(response)).toBe('/private-monitors');
  });

  it('sends signed-out visits to deeper monitor pages and the account page to sign in, with the way back', () => {
    expect(target(visit('/monitors/new'))).toBe('/login?next=%2Fmonitors%2Fnew');
    expect(target(visit('/account'))).toBe('/login?next=%2Faccount');
    expect(target(visit('/monitors/abc/edit?x=1'))).toBe('/login?next=%2Fmonitors%2Fabc%2Fedit%3Fx%3D1');
  });

  it('lets a visitor with a session cookie through', () => {
    expect(target(visit('/monitors', { cookie: `${SESSION_COOKIE}=token` }))).toBeNull();
    expect(target(visit('/account', { cookie: `${SESSION_COOKIE}=token` }))).toBeNull();
  });

  it('never redirects a form post, signed out or not', () => {
    expect(target(visit('/monitors', { method: 'POST' }))).toBeNull();
    expect(target(visit('/account', { method: 'POST' }))).toBeNull();
  });

  it('leaves public pages alone', () => {
    expect(target(visit('/'))).toBeNull();
    expect(target(visit('/private-monitors'))).toBeNull();
    expect(target(visit('/models'))).toBeNull();
  });

  describe('re-issuing the session cookie', () => {
    const cookie = `${SESSION_COOKIE}=token`;
    const reissued = (response: Response) => response.headers.get('set-cookie');

    it('happens on a full page load', () => {
      expect(reissued(visit('/models', { cookie, dest: 'document' }))).toMatch(new RegExp(`^${SESSION_COOKIE}=token;.*Max-Age=2592000`));
    });

    it("does not happen on the router's own requests, so one still in flight at sign-out cannot put the cookie back", () => {
      expect(reissued(visit('/models', { cookie, dest: 'empty' }))).toBeNull();
      expect(reissued(visit('/account', { cookie, dest: 'empty' }))).toBeNull();
    });

    it('still happens on every GET for a browser that sends no Sec-Fetch-Dest', () => {
      expect(reissued(visit('/models', { cookie }))).toMatch(new RegExp(`^${SESSION_COOKIE}=token;`));
    });

    it('never happens without a cookie or on a form post', () => {
      expect(reissued(visit('/models', { dest: 'document' }))).toBeNull();
      expect(reissued(visit('/account', { cookie, dest: 'document', method: 'POST' }))).toBeNull();
    });
  });
});
