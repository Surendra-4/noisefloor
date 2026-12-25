import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { createDb, type Db } from './client';

/** A fresh, fully migrated database in a temp file. Each test file should create its own. */
export async function createTestDb(): Promise<Db> {
  const dir = mkdtempSync(join(tmpdir(), 'noisefloor-test-'));
  const db = createDb(`file:${join(dir, 'test.db')}`, undefined);
  await migrate(db, { migrationsFolder: 'drizzle' });
  return db;
}
