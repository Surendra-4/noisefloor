import { expect, test } from 'vitest';
import { createTestDb } from './testing';
import { models } from './schema';

test('migrations apply and rows round-trip', async () => {
  const db = await createTestDb();
  await db.insert(models).values({
    id: 'mock/steady',
    provider: 'mock',
    apiModel: 'steady',
    name: 'Steady',
    vendor: 'Simulated',
    pinned: true,
    simulated: true,
    createdAt: new Date(0),
  });
  const rows = await db.select().from(models);
  expect(rows).toHaveLength(1);
  expect(rows[0].active).toBe(true);
});
