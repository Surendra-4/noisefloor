import { describe, expect, test } from 'vitest';
import { createTestDb } from '@/db/testing';
import { users } from '@/db/schema';
import { getAccountCreatedAt } from './profile';

describe('account creation time', async () => {
  const db = await createTestDb();
  const created = new Date('2026-12-24T17:31:25.000Z');
  await db.insert(users).values({ id: 'u1', email: 'a@example.com', passwordHash: 'x', createdAt: created });

  test('returns the stored creation time of that user', async () => {
    expect(await getAccountCreatedAt(db, 'u1')).toEqual(created);
  });

  test('returns null for an unknown user', async () => {
    expect(await getAccountCreatedAt(db, 'nobody')).toBeNull();
  });
});
