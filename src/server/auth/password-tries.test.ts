import { describe, expect, test, vi } from 'vitest';
import { users } from '@/db/schema';
import { createTestDb } from '@/db/testing';

const request = vi.hoisted(() => ({ db: null as unknown, token: '' }));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => request.db }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: request.token }), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock('next/cache', () => ({ io: async () => {}, refresh: () => {} }));

const { changePassword, deleteAccount } = await import('./actions');
const { hashPassword } = await import('./password');
const { createSession } = await import('./session');

const PASSWORD = 'long enough password';
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [name, value] of Object.entries(fields)) f.set(name, value);
  return f;
};

describe('guessing the password from a stolen session', async () => {
  const db = await createTestDb();
  request.db = db;
  const passwordHash = await hashPassword(PASSWORD);
  await db.insert(users).values(['u1', 'u2'].map((id) => ({ id, email: `${id}@example.com`, passwordHash, createdAt: new Date() })));

  test('both password forms share ten tries, after which even the right password is refused', async () => {
    request.token = (await createSession(db, 'u1')).token;
    const change = (currentPassword: string) => changePassword(null, form({ currentPassword, newPassword: 'another long password' }));
    const remove = (password: string) => deleteAccount(null, form({ password }));
    for (let i = 0; i < 5; i++) {
      expect(await change(`guess ${i}`)).toEqual({ ok: false, error: 'That password is incorrect.' });
      expect(await remove(`guess ${i}`)).toEqual({ ok: false, error: 'That password is incorrect.' });
    }
    const blocked = { ok: false, error: expect.stringMatching(/Too many attempts/) };
    expect(await change(PASSWORD)).toEqual(blocked);
    expect(await remove(PASSWORD)).toEqual(blocked);
    expect(await db.$count(users)).toBe(2);
  });

  test('another user is not affected', async () => {
    request.token = (await createSession(db, 'u2')).token;
    expect(await changePassword(null, form({ currentPassword: PASSWORD, newPassword: 'another long password' }))).toMatchObject({ ok: true });
  });
});
