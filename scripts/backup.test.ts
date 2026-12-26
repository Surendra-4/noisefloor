import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createClient } from '@libsql/client';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client';
import * as t from '../src/db/schema';
import { createTestDb } from '../src/db/testing';
import { createBackup, decryptBackup, summary, verifyBackup } from './backup';

const PASSPHRASE = 'correct horse battery staple, twice over';
const EMAIL = 'reader@example.com';
const OUTPUT = 'He said "42", then wrote:\n\tnaïve; 你好; DROP TABLE samples;--';
/** More than two pages of the copy. */
const SAMPLES = 1_203;

const dir = mkdtempSync(join(tmpdir(), 'backup-test-'));
const backup = join(dir, 'backup.nfbak');
let db: Db;
let source: { url: string };

/** A file as version 1 of the format wrote it, with the rows per table in the clear. */
function version1(database: Buffer, tables: Record<string, number>): Buffer {
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const header = Buffer.from(JSON.stringify({ version: 1, createdAt: '2026-12-26T18:00:00.000Z', salt: salt.toString('base64'), nonce: nonce.toString('base64'), tables }));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  const prefix = Buffer.concat([Buffer.from('NFBACKUP'), length, header]);
  const key = scryptSync(PASSPHRASE, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(prefix);
  return Buffer.concat([prefix, cipher.update(gzipSync(database)), cipher.final(), cipher.getAuthTag()]);
}

/** Every object and row of a database, with integers and floating-point numbers kept apart. */
async function contents(url: string) {
  const client = createClient({ url, intMode: 'bigint' });
  try {
    const schema = (await client.execute("select type, name, tbl_name, sql from sqlite_master where name not glob 'sqlite_autoindex*' order by type, name")).rows.map((r) => Array.from(r));
    const rows: Record<string, unknown[]> = {};
    for (const [type, name] of schema) {
      if (type === 'table') rows[String(name)] = (await client.execute(`select * from "${name}" order by 1, 2`)).rows.map((r) => Array.from(r));
    }
    return { schema, rows };
  } finally {
    client.close();
  }
}

beforeAll(async () => {
  db = await createTestDb();
  const file = (await db.$client.execute('pragma database_list')).rows[0].file;
  source = { url: `file:${file}` };

  const now = new Date(1_798_000_000_123);
  await db.insert(t.users).values({ id: 'u1', email: EMAIL, passwordHash: 'hash', createdAt: now });
  await db.insert(t.sessions).values({ id: 's1', userId: 'u1', createdAt: now, expiresAt: now });
  await db.insert(t.models).values({ id: 'mock/a', provider: 'mock', apiModel: 'a', name: 'A', vendor: 'Mock', pinned: true, createdAt: now });
  await db.insert(t.runs).values({ id: 'r1', modelId: 'mock/a', suiteVersion: 'v1', day: '2026-12-20', trigger: 'demo', status: 'complete', plannedSamples: SAMPLES, startedAt: now });
  await db.insert(t.samples).values(
    Array.from({ length: SAMPLES }, (_, i) => ({
      runId: 'r1',
      modelId: 'mock/a',
      suiteVersion: 'v1',
      day: '2026-12-20',
      itemId: `item-${i}`,
      category: 'maths',
      rep: 0,
      ok: i % 7 !== 0,
      passed: i % 7 === 0 ? null : i % 2 === 0,
      latencyMs: i,
      costUsd: i / 3,
      output: i % 7 === 0 ? null : OUTPUT,
      createdAt: now,
    })),
  );
  // The next id must stay above every id ever used, not only above those still there.
  await db.delete(t.samples).where(eq(t.samples.id, SAMPLES));

  await createBackup(source, backup, PASSPHRASE);
}, 60_000);

describe('backup', () => {
  it('restores every table, index, row and id counter exactly', async () => {
    const restored = join(dir, 'restored.db');
    const manifest = await decryptBackup(backup, restored, PASSPHRASE);

    const before = await contents(source.url);
    const after = await contents(`file:${restored}`);
    expect(after).toEqual(before);
    expect(after.rows.samples).toHaveLength(SAMPLES - 1);
    expect(after.rows.sqlite_sequence).toContainEqual(['samples', BigInt(SAMPLES)]);
    expect(manifest.tables).toEqual(Object.fromEntries(Object.entries(before.rows).map(([name, rows]) => [name, rows.length])));
  });

  it('writes the restored file in WAL mode, which Turso needs to import it, and leaves no side files', async () => {
    const restored = join(dir, 'wal.db');
    await decryptBackup(backup, restored, PASSPHRASE);
    // https://sqlite.org/fileformat2.html#file_format_version_numbers: bytes 18 and 19 are 2 for WAL.
    expect([...readFileSync(restored).subarray(18, 20)]).toEqual([2, 2]);
    expect([existsSync(`${restored}-wal`), existsSync(`${restored}-shm`)]).toEqual([false, false]);
  });

  it('verifies a good backup', async () => {
    expect((await verifyBackup(backup, PASSPHRASE)).tables).toMatchObject({ users: 1, samples: SAMPLES - 1 });
  });

  it('shows no row data, table name or row count in the encrypted file', () => {
    const file = readFileSync(backup);
    for (const text of [EMAIL, 'SQLite format 3', '"users"', '"sessions"', '"samples"']) expect(file.includes(text), text).toBe(false);
  });

  it('still reads a version 1 file', async () => {
    const restored = join(dir, 'from-version-1.db');
    const { tables } = await decryptBackup(backup, join(dir, 'version-1-source.db'), PASSPHRASE);
    const old = join(dir, 'version-1.nfbak');
    writeFileSync(old, version1(readFileSync(join(dir, 'version-1-source.db')), tables));

    expect(await decryptBackup(old, restored, PASSPHRASE)).toEqual({ createdAt: '2026-12-26T18:00:00.000Z', tables });
    expect((await contents(`file:${restored}`)).rows.samples).toHaveLength(SAMPLES - 1);
  });

  it('leaves the rows per table out of a quiet summary', () => {
    const manifest = { createdAt: '2026-12-27T05:00:00.000Z', tables: { users: 3, samples: 40 } };
    expect(summary(manifest, false)).toMatch(/3 {2}users\n +40 {2}samples\n/);
    expect(summary(manifest, true)).toMatch(/^Backup of 2026-12-27T05:00:00.000Z: 2 tables, 43 rows\./);
    expect(summary(manifest, true)).not.toMatch(/users|samples/);
  });

  it('refuses a wrong passphrase and leaves no file behind', async () => {
    const restored = join(dir, 'wrong.db');
    await expect(decryptBackup(backup, restored, `${PASSPHRASE}!`)).rejects.toThrow(/wrong passphrase/);
    expect(existsSync(restored)).toBe(false);
  });

  it('refuses a file changed anywhere: the body, the tag, the header, the row counts in it, or its length', async () => {
    const good = readFileSync(backup);
    const flipped = (at: number) => {
      const copy = Buffer.from(good);
      copy[at] ^= 1;
      return copy;
    };
    /** Replaces the first character of a value in the header, which stays valid JSON. */
    const altered = (field: string) => {
      const copy = Buffer.from(good);
      const at = good.indexOf(`"${field}":"`) + `"${field}":"`.length;
      copy.write(good.toString('latin1', at, at + 1) === '3' ? '4' : '3', at);
      return copy;
    };

    const changed = { body: flipped(good.length - 1_000), tag: flipped(good.length - 1), date: altered('createdAt'), counts: altered('tables'), cut: good.subarray(0, -100) };
    for (const [name, bytes] of Object.entries(changed)) {
      const file = join(dir, `${name}.nfbak`);
      writeFileSync(file, bytes);
      await expect(verifyBackup(file, PASSPHRASE), name).rejects.toThrow(/damaged or was changed/);
    }
  });

  it('refuses a file that is not a backup', async () => {
    const file = join(dir, 'other.nfbak');
    writeFileSync(file, 'SQLite format 3 and some more text');
    await expect(verifyBackup(file, PASSPHRASE)).rejects.toThrow(/not a backup/);
  });

  it('never writes a backup without a long passphrase', async () => {
    const out = join(dir, 'plain.nfbak');
    for (const weak of ['', PASSPHRASE.slice(0, 31)]) await expect(createBackup(source, out, weak)).rejects.toThrow(/at least 32 characters/);
    expect(existsSync(out)).toBe(false);
    await expect(verifyBackup(backup, '')).rejects.toThrow(/BACKUP_PASSPHRASE is not set/);
  });

  it('overwrites neither a backup nor a database', async () => {
    const existing = join(dir, 'existing');
    writeFileSync(existing, 'keep me');
    await expect(createBackup(source, existing, PASSPHRASE)).rejects.toThrow(/EEXIST/);
    await expect(decryptBackup(backup, existing, PASSPHRASE)).rejects.toThrow(/EEXIST/);
    expect(readFileSync(existing, 'utf8')).toBe('keep me');
  });

  it('refuses an empty database, which means the address is wrong', async () => {
    await expect(createBackup({ url: `file:${join(dir, 'empty.db')}` }, join(dir, 'empty.nfbak'), PASSPHRASE)).rejects.toThrow(/no tables/);
  });
});
