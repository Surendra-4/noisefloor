import { beforeEach, describe, expect, test, vi } from 'vitest';

// A request with no session cookie, the Referer and host the test sets, and `redirect` that throws what it was given.
const { request, Redirected } = vi.hoisted(() => {
  class Redirected extends Error {
    constructor(readonly url: string) {
      super(`redirect ${url}`);
    }
  }
  return { request: { referer: null as string | null, host: 'noisefloor.test' as string | null, forwardedHost: null as string | null }, Redirected };
});
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => {
    const h = new Headers();
    if (request.referer !== null) h.set('referer', request.referer);
    if (request.host !== null) h.set('host', request.host);
    if (request.forwardedHost !== null) h.set('x-forwarded-host', request.forwardedHost);
    return h;
  },
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Redirected(url);
  },
}));

const accounts = await import('@/server/accounts/actions');
const auth = await import('@/server/auth/actions');
const monitors = await import('@/server/monitors/actions');
const { signInAgainPath } = await import('./action-user');

beforeEach(() => {
  request.referer = null;
  request.host = 'noisefloor.test';
  request.forwardedHost = null;
});

describe('signInAgainPath', () => {
  test('sends the visitor back to the page the form was on, saying why', () => {
    expect(signInAgainPath('https://noisefloor.test/monitors/m1/edit', 'noisefloor.test', '/monitors')).toBe('/login?next=%2Fmonitors%2Fm1%2Fedit&session=ended');
    expect(signInAgainPath('http://localhost:3210/monitors?sort=name', 'localhost:3210', '/monitors')).toBe('/login?next=%2Fmonitors%3Fsort%3Dname&session=ended');
  });

  test('never another site: a Referer from another host, an unusable one or none falls back', () => {
    const fallback = '/login?next=%2Faccount&session=ended';
    expect(signInAgainPath('https://evil.example/account', 'noisefloor.test', '/account')).toBe(fallback);
    expect(signInAgainPath('https://noisefloor.test//evil.example/x', 'noisefloor.test', '/account')).toBe(fallback);
    expect(signInAgainPath('not a url', 'noisefloor.test', '/account')).toBe(fallback);
    expect(signInAgainPath(null, 'noisefloor.test', '/account')).toBe(fallback);
    expect(signInAgainPath('https://noisefloor.test/monitors', null, '/account')).toBe(fallback);
  });

  test('a fallback that is not a path on this site is dropped too', () => {
    expect(signInAgainPath(null, 'noisefloor.test', 'https://evil.example/')).toBe('/login?session=ended');
  });
});

describe('every signed-in action, when the session has ended', () => {
  const form = () => {
    const f = new FormData();
    f.set('id', 'm1');
    return f;
  };
  const actions: Array<[string, () => Promise<unknown>, string]> = [
    ['createMonitor', () => monitors.createMonitor(null, form()), '/monitors'],
    ['updateMonitor', () => monitors.updateMonitor(null, form()), '/monitors'],
    ['deleteMonitor', () => monitors.deleteMonitor(null, form()), '/monitors'],
    ['setMonitorStatus', () => monitors.setMonitorStatus(null, form()), '/monitors'],
    ['resetBaseline', () => monitors.resetBaseline(null, form()), '/monitors'],
    ['runMonitorNow', () => monitors.runMonitorNow(null, form()), '/monitors'],
    ['addProviderKey', () => accounts.addProviderKey(null, form()), '/account'],
    ['deleteProviderKey', () => accounts.deleteProviderKey(null, form()), '/account'],
    ['addChannel', () => accounts.addChannel(null, form()), '/account'],
    ['deleteChannel', () => accounts.deleteChannel(null, form()), '/account'],
    ['sendTestAlert', () => accounts.sendTestAlert(null, form()), '/account'],
    ['resendVerification', () => auth.resendVerification(), '/account'],
    ['changePassword', () => auth.changePassword(null, form()), '/account'],
    ['deleteAccount', () => auth.deleteAccount(null, form()), '/account'],
  ];

  test.each(actions)('%s redirects to sign in, back to the page it was called from', async (_, run) => {
    request.referer = 'https://noisefloor.test/monitors/m1/edit';
    await expect(run()).rejects.toThrow(new Redirected('/login?next=%2Fmonitors%2Fm1%2Fedit&session=ended'));
  });

  test.each(actions)('%s falls back to its own area without a Referer', async (_, run, fallback) => {
    await expect(run()).rejects.toThrow(new Redirected(`/login?next=${encodeURIComponent(fallback)}&session=ended`));
  });

  test('behind a proxy, the forwarded host is the one the Referer must match', async () => {
    request.host = 'app:3000';
    request.forwardedHost = 'noisefloor.test';
    request.referer = 'https://noisefloor.test/account';
    await expect(accounts.addProviderKey(null, form())).rejects.toThrow(new Redirected('/login?next=%2Faccount&session=ended'));
  });

  test('every action module that checks for a user is covered above', () => {
    const covered = new Set(actions.map(([name]) => name));
    const signedOut = ['signUp', 'logIn', 'logOut', 'requestPasswordReset', 'resetPassword', 'verifyEmail'];
    const all = [...Object.keys(monitors), ...Object.keys(accounts), ...Object.keys(auth)].filter((name) => !signedOut.includes(name));
    expect(all.filter((name) => !covered.has(name))).toEqual([]);
  });
});
