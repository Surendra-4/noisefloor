/**
 * Encrypted database backups, restore-tested when they are made: `create` rebuilds the database in a
 * fresh SQLite file and checks that copy before it is written out.
 *
 *   pnpm backup create --out backup.nfbak                 back up DATABASE_URL (as in scripts/migrate.ts)
 *   pnpm backup verify backup.nfbak                       decrypt to a temporary file and check it again
 *   pnpm backup decrypt backup.nfbak --out restored.db    decrypt for a real restore (DEPLOY.md)
 *
 * All three need BACKUP_PASSPHRASE. Nothing here prints a row or writes one unencrypted, except the file
 * `decrypt` is asked for. A backup holds users' email addresses and their encrypted provider keys.
 * `--quiet` leaves the row count of each table out of the output. The daily workflow uses it: in a public
 * repository anyone can read the job's log and download the file, and the counts tell how many users there are.
 *
 * File format, version 2. The cipher is AES-256-GCM, with one key, scrypt(passphrase, salt, N=2^17, r=8, p=1):
 *   8 bytes   the text NFBACKUP
 *   4 bytes   length of the header, big-endian
 *   header    JSON: version, createdAt, salt, nonce, tablesNonce and tables. The last four are base64, and
 *             `tables` is the rows per table as JSON, encrypted under tablesNonce, with its tag at the end
 *   body      the SQLite file, gzipped, then encrypted under nonce. Everything before it is authenticated too
 *   16 bytes  the tag of the body
 * Version 1 (26 December 2026) is the same with the rows per table in the clear. It can still be read.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, realpathSync } from 'node:fs';
import { appendFile, mkdtemp, open, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGunzip, createGzip } from 'node:zlib';
import { createClient, type Client } from '@libsql/client';

const MAGIC = Buffer.from('NFBACKUP');
const PREFIX_BYTES = MAGIC.length + 4;
const TAG_BYTES = 16;
/** Whoever has the file can try passphrases on it for as long as they like. `openssl rand -base64 32` gives 44 characters. */
const MIN_PASSPHRASE = 32;
/**
 * Rows per read, tried in turn. Small, because a libSQL server limits the size of one reply and a sample
 * holds a whole answer; and smaller again when the source is slow, because the server drops a transaction
 * whose client is busy receiving a large page. Seen in the restore drill of 26 Dec 2026: a database that
 * Turso had just imported took 9 s for a page of 500, and the open transaction then failed with
 * "HTTP status 404" or "stored sql reference is invalid". Pages of 100 took about a second each.
 */
const PAGE_SIZES = [500, 100, 20];
/** The two failures above: the server no longer knows the transaction. Anything else is not retried. */
const lostTransaction = (error: unknown) => error instanceof Error && /HTTP status 404|stored sql reference is invalid/.test(error.message);

/** Rows per table. */
type Counts = Record<string, number>;

export interface Manifest {
  createdAt: string;
  tables: Counts;
}

type Header = { createdAt: string; salt: string; nonce: string } & ({ version: 1; tables: Counts } | { version: 2; tables: string; tablesNonce: string });

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

// ── Copying and checking ────────────────────────────────────────────────

/** Every table, `sqlite_sequence` (the AUTOINCREMENT counters) last because filling the others changes it. */
const TABLES = `select name, sql from sqlite_master where type = 'table' and (name = 'sqlite_sequence' or name not glob 'sqlite_*')
  and name not glob 'libsql_*' order by name = 'sqlite_sequence', rowid`;

async function count(db: Pick<Client, 'execute'>, table: string): Promise<number> {
  return Number((await db.execute(`select count(*) from ${quote(table)}`)).rows[0][0]);
}

/** Rebuilds the source database in the new file `path`. Everything is read in one transaction, so the copy is one moment in time. */
async function copyDatabase(source: { url: string; authToken?: string }, path: string, pageRows: number): Promise<Counts> {
  // Integers as bigint: exact, and written back as integers rather than as floating-point numbers.
  const from = createClient({ ...source, intMode: 'bigint' });
  // One connection, so that the pragmas below apply to the transaction too.
  const to = createClient({ url: `file:${path}`, intMode: 'bigint', concurrency: 1 });
  try {
    const read = await from.transaction('read');
    await to.execute('pragma foreign_keys = off');
    const write = await to.transaction('write');

    const counts: Counts = {};
    for (const { name, sql } of (await read.execute(TABLES)).rows as unknown as { name: string; sql: string }[]) {
      // SQLite creates sqlite_sequence itself, and filling the other tables has put rows in it.
      await write.execute(name === 'sqlite_sequence' ? 'delete from sqlite_sequence' : sql);
      let after = -(2n ** 63n);
      for (;;) {
        const page = await read.execute({ sql: `select rowid, * from ${quote(name)} where rowid > ? order by rowid limit ${pageRows}`, args: [after] });
        if (page.rows.length === 0) break;
        const columns = page.columns.slice(1);
        const tuple = `(${columns.map(() => '?').join(', ')})`;
        await write.execute({
          sql: `insert into ${quote(name)} (${columns.map(quote).join(', ')}) values ${page.rows.map(() => tuple).join(', ')}`,
          args: page.rows.flatMap((row) => Array.from(row).slice(1)),
        });
        after = page.rows.at(-1)![0] as bigint;
      }
      counts[name] = await count(read, name);
    }
    if (Object.keys(counts).length === 0) throw new Error('The database has no tables: is DATABASE_URL right?');

    // After the rows, so that loading them does not maintain the indexes or fire a trigger.
    const rest = await read.execute("select sql from sqlite_master where type <> 'table' and sql is not null and name not glob 'libsql_*' order by rowid");
    for (const row of rest.rows) await write.execute(row[0] as string);

    await write.commit();
    read.close();
    // Turso only imports a file in WAL mode (https://docs.turso.tech/cli/db/import).
    await to.execute('pragma journal_mode = wal');
    await to.execute('pragma wal_checkpoint(truncate)');
    return counts;
  } finally {
    from.close();
    to.close();
  }
}

/** Throws unless `path` is a sound SQLite database with exactly the expected tables and row counts. */
async function checkDatabase(path: string, expected: Counts): Promise<void> {
  const db = createClient({ url: `file:${path}` });
  try {
    const integrity = await db.execute('pragma integrity_check');
    if (integrity.rows[0]?.[0] !== 'ok') throw new Error("The copy fails SQLite's integrity check.");
    const orphans = await db.execute('pragma foreign_key_check');
    if (orphans.rows.length > 0) {
      const tables = [...new Set(orphans.rows.map((row) => row.table))].join(', ');
      throw new Error(`Some rows point at a row that does not exist (in ${tables}).`);
    }
    const names = (await db.execute(TABLES)).rows.map((row) => row[0] as string);
    for (const name of new Set([...names, ...Object.keys(expected)])) {
      // Without the numbers: this message reaches the job log even with --quiet.
      if (!names.includes(name) || (await count(db, name)) !== expected[name]) throw new Error(`Table ${name} does not have the rows it should.`);
    }
  } finally {
    db.close();
    // The driver can leave SQLite's side files behind. Nothing was written here, so they hold nothing.
    await Promise.all(['-wal', '-shm'].map((suffix) => rm(path + suffix, { force: true })));
  }
}

// ── The encrypted file ──────────────────────────────────────────────────

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  if (!passphrase) throw new Error('BACKUP_PASSPHRASE is not set.');
  return scryptSync(passphrase, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });
}

function sealTables(tables: Counts, key: Buffer, nonce: Buffer): string {
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  return Buffer.concat([cipher.update(JSON.stringify(tables)), cipher.final(), cipher.getAuthTag()]).toString('base64');
}

function openTables(header: Header, key: Buffer): Counts {
  if (header.version === 1) return header.tables;
  const sealed = Buffer.from(header.tables, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(header.tablesNonce, 'base64')).setAuthTag(sealed.subarray(-TAG_BYTES));
  return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(0, -TAG_BYTES)), decipher.final()]).toString()) as Counts;
}

async function readHeader(file: string): Promise<{ header: Header; prefix: Buffer; bodyEnd: number; tag: Buffer }> {
  const handle = await open(file);
  try {
    const { size } = await handle.stat();
    const read = async (start: number, length: number) => {
      if (start < 0 || start + length > size) throw new Error(`${file} is not a backup made by this script, or it is cut short.`);
      return (await handle.read(Buffer.alloc(length), 0, length, start)).buffer;
    };
    const start = await read(0, PREFIX_BYTES);
    if (!start.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error(`${file} is not a backup made by this script.`);
    const prefix = await read(0, PREFIX_BYTES + start.readUInt32BE(MAGIC.length));
    const header = JSON.parse(prefix.toString('utf8', PREFIX_BYTES)) as Header;
    const version: number = header.version;
    if (version !== 1 && version !== 2) throw new Error(`${file} has format version ${version}; this script reads versions 1 and 2.`);
    return { header, prefix, bodyEnd: size - TAG_BYTES, tag: await read(size - TAG_BYTES, TAG_BYTES) };
  } finally {
    await handle.close();
  }
}

/** Backs up `source` into the new file `out`, after checking the copy. */
export async function createBackup(source: { url: string; authToken?: string }, out: string, passphrase: string): Promise<Manifest> {
  if (passphrase.length < MIN_PASSPHRASE) {
    throw new Error(`BACKUP_PASSPHRASE must be set, with at least ${MIN_PASSPHRASE} characters. Backups are never written unencrypted.`);
  }
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const tablesNonce = randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const dir = await mkdtemp(join(tmpdir(), 'backup-'));
  try {
    const createdAt = new Date().toISOString();
    let copy = '';
    let tables: Counts | undefined;
    for (const [attempt, pageRows] of PAGE_SIZES.entries()) {
      // A new file for each attempt: the one a failed attempt leaves behind is half written.
      copy = join(dir, `copy-${pageRows}.db`);
      try {
        tables = await copyDatabase(source, copy, pageRows);
        break;
      } catch (error) {
        if (!lostTransaction(error) || attempt === PAGE_SIZES.length - 1) throw error;
        console.error(`The server dropped the read transaction at ${pageRows} rows a page; starting again with ${PAGE_SIZES[attempt + 1]}.`);
      }
    }
    if (!tables) throw new Error('The copy did not run.');
    await checkDatabase(copy, tables);

    const header: Header = {
      version: 2,
      createdAt,
      salt: salt.toString('base64'),
      nonce: nonce.toString('base64'),
      tablesNonce: tablesNonce.toString('base64'),
      tables: sealTables(tables, key, tablesNonce),
    };
    const headerBytes = Buffer.from(JSON.stringify(header));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(headerBytes.length);
    const prefix = Buffer.concat([MAGIC, length, headerBytes]);

    await writeFile(out, prefix, { flag: 'wx', mode: 0o600 });
    try {
      const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(prefix);
      await pipeline(createReadStream(copy), createGzip(), cipher, createWriteStream(out, { flags: 'a' }));
      await appendFile(out, cipher.getAuthTag());
    } catch (error) {
      await rm(out, { force: true });
      throw error;
    }
    return { createdAt, tables };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Decrypts a backup into the new file `out` and checks it against the row counts stored with it. Leaves no file behind when anything is wrong. */
export async function decryptBackup(backup: string, out: string, passphrase: string): Promise<Manifest> {
  const { header, prefix, bodyEnd, tag } = await readHeader(backup);
  const key = deriveKey(passphrase, Buffer.from(header.salt, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(header.nonce, 'base64')).setAAD(prefix).setAuthTag(tag);
  // Created here, so that an existing file is refused before anything below could delete it.
  await writeFile(out, '', { flag: 'wx', mode: 0o600 });
  try {
    await pipeline(createReadStream(backup, { start: prefix.length, end: bodyEnd - 1 }), decipher, createGunzip(), createWriteStream(out)).catch((error: Error) => {
      throw new Error(`Cannot decrypt ${backup}: wrong passphrase, or the file is damaged or was changed (${error.message}).`);
    });
    // Only now: decrypting the body has shown that the header is the one it was written with.
    const tables = openTables(header, key);
    await checkDatabase(out, tables);
    return { createdAt: header.createdAt, tables };
  } catch (error) {
    await rm(out, { force: true });
    throw error;
  }
}

/** Decrypts to a temporary file, runs the checks and deletes it. */
export async function verifyBackup(backup: string, passphrase: string): Promise<Manifest> {
  const dir = await mkdtemp(join(tmpdir(), 'backup-'));
  try {
    return await decryptBackup(backup, join(dir, 'copy.db'), passphrase);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ── Command line ────────────────────────────────────────────────────────

/** What the command says about a backup that passed its checks. `quiet` leaves out the rows per table. */
export function summary({ createdAt, tables }: Manifest, quiet: boolean): string {
  const rows = Object.values(tables);
  const list = quiet ? '' : Object.entries(tables).map(([table, n]) => `${String(n).padStart(9)}  ${table}\n`).join('');
  const total = rows.reduce((sum, n) => sum + n, 0);
  return `${list}Backup of ${createdAt}: ${rows.length} tables, ${total} rows. The integrity check, foreign keys and row counts are all right.`;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ options: { out: { type: 'string' }, quiet: { type: 'boolean', default: false } }, allowPositionals: true });
  const [command, file] = positionals;
  const passphrase = process.env.BACKUP_PASSPHRASE ?? '';

  let backup: string;
  let manifest: Manifest;
  if (command === 'create' && values.out) {
    backup = values.out;
    manifest = await createBackup({ url: process.env.DATABASE_URL || 'file:.data/local.db', authToken: process.env.DATABASE_AUTH_TOKEN }, backup, passphrase);
  } else if (command === 'verify' && file) {
    backup = file;
    manifest = await verifyBackup(backup, passphrase);
  } else if (command === 'decrypt' && file && values.out) {
    backup = file;
    manifest = await decryptBackup(backup, values.out, passphrase);
  } else {
    throw new Error('Usage: backup create --out <file> | verify <file> | decrypt <file> --out <database file>   (--quiet: no row counts per table)');
  }

  const sha256 = createHash('sha256');
  await pipeline(createReadStream(backup), sha256);
  console.log(summary(manifest, values.quiet));
  console.log(`${backup}: ${(await stat(backup)).size} bytes, SHA-256 ${sha256.digest('hex')}`);
  if (command === 'decrypt') console.log(`Decrypted to ${values.out}. It holds personal data in the clear: delete it when you are done.`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
