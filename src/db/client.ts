import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';

const DEFAULT_URL = 'file:.data/local.db';

/** Open a database. Local files work with no setup; production points DATABASE_URL at a libSQL server. */
export function createDb(url = process.env.DATABASE_URL || DEFAULT_URL, authToken = process.env.DATABASE_AUTH_TOKEN) {
  if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true });
  return drizzle(createClient({ url, authToken }), { schema });
}

export type Db = ReturnType<typeof createDb>;

let shared: Db | undefined;

/** Process-wide connection for the web app and CLI entry points. Library code takes a `Db` argument instead. */
export function getDb(): Db {
  return (shared ??= createDb());
}
