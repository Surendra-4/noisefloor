import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';
import { SESSION_COOKIE } from './server/auth/cookie';

const visit = (path: string, init?: { method?: string; cookie?: string }) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      method: init?.method ?? 'GET',
      headers: init?.cookie ? { cookie: init.cookie } : undefined,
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
});
