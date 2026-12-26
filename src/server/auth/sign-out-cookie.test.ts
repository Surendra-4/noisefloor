import { NextResponse } from 'next/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { users } from '@/db/schema';
import { createTestDb } from '@/db/testing';

const request = vi.hoisted(() => ({
  db: null as unknown,
  token: '',
  set: [] as unknown[][],
  deleted: [] as unknown[][],
}));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => request.db }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => (request.token ? { value: request.token } : undefined),
    set: (...call: unknown[]) => void request.set.push(call),
    delete: (...call: unknown[]) => void request.deleted.push(call),
  }),
  headers: async () => new Headers(),
}));
vi.mock('next/cache', () => ({ io: async () => {}, refresh: () => {} }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const { deleteAccount, logOut } = await import('./actions');
const { SESSION_COOKIE, expiredSessionCookieOptions } = await import('./cookie');
const { hashPassword } = await import('./password');
const { createSession, validateSession } = await import('./session');

const PASSWORD = 'long enough password';

afterEach(() => {
  request.set = [];
  request.deleted = [];
  vi.unstubAllEnvs();
});

describe('removing the session cookie', async () => {
  const db = await createTestDb();
  request.db = db;
  await db.insert(users).values({ id: 'u1', email: 'u1@example.com', passwordHash: await hashPassword(PASSWORD), createdAt: new Date() });

  // `cookies().delete()` sends no `Secure`, which a browser requires on every `Set-Cookie` for a `__Host-` name.
  const removed = [[SESSION_COOKIE, '', expiredSessionCookieOptions]];

  test('signing out ends the session and expires the cookie with the attributes it was set with', async () => {
    const { token } = await createSession(db, 'u1');
    request.token = token;
    await expect(logOut()).rejects.toThrow('redirect /');
    expect(await validateSession(db, token)).toBeNull();
    expect(request.set).toEqual(removed);
    expect(request.deleted).toEqual([]);
  });

  test('deleting the account expires the cookie the same way', async () => {
    request.token = (await createSession(db, 'u1')).token;
    const form = new FormData();
    form.set('password', PASSWORD);
    await expect(deleteAccount(null, form)).rejects.toThrow('redirect /');
    expect(await db.$count(users)).toBe(0);
    expect(request.set).toEqual(removed);
    expect(request.deleted).toEqual([]);
  });

  test('in production the removal is a Set-Cookie a browser accepts for a __Host- name', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const production = await import('./cookie');
    expect(production.SESSION_COOKIE).toBe('__Host-session');
    const response = NextResponse.next();
    response.cookies.set(production.SESSION_COOKIE, '', production.expiredSessionCookieOptions);
    const header = response.headers.get('set-cookie') ?? '';
    expect(header).toMatch(/^__Host-session=;/);
    expect(header).toMatch(/;\s*Path=\/(;|$)/i);
    expect(header).toMatch(/;\s*Secure(;|$)/i);
    expect(header).toMatch(/;\s*Max-Age=0(;|$)/i);
    expect(header).not.toMatch(/;\s*Domain=/i);
  });
});
