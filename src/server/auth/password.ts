import 'server-only';
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { UserError } from '@/server/accounts/result';

// One of the equivalent scrypt profiles in OWASP's Password Storage Cheat Sheet
// (https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt):
// N=2^14 (16 MiB), r=8, p=5. Same minimum defence as N=2^17/p=1 at an eighth of the memory, so a
// burst of logins cannot exhaust an instance; about 0.17 s per hash.
const N = 2 ** 14;
const R = 8;
const P = 5;
const KEY_BYTES = 64;

/** Hashes in flight per process, and how many more may wait. Beyond that, attempts are refused at once. */
export const hashLimits = { concurrent: 4, queued: 16 } as const;
let active = 0;
const waiting: Array<() => void> = [];

async function withHashSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active < hashLimits.concurrent) {
    active++;
  } else {
    if (waiting.length >= hashLimits.queued) throw new UserError('The server is busy. Try again in a moment.');
    // The finishing hash hands its slot straight to us, so `active` is not incremented here.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;

function derive(password: string, salt: Buffer, opts: { N: number; r: number; p: number }): Promise<Buffer> {
  // scrypt needs 128·N·r bytes; the ceiling is set from the stored parameters so older, costlier hashes still verify.
  const options: ScryptOptions = { ...opts, maxmem: 256 * opts.N * opts.r };
  return withHashSlot(
    () =>
      new Promise((resolve, reject) =>
        scrypt(password.normalize('NFKC'), salt, KEY_BYTES, options, (err, key) => (err ? reject(err) : resolve(key))),
      ),
  );
}

/** Returns `scrypt$N$r$p$salt$hash`, so the cost can be raised later without breaking stored hashes. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, { N, r: R, p: P });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !hash) throw new Error('Unrecognised password hash format.');
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | undefined;

/** Burns the same time as a real check, so a login for an unknown email is not faster than a wrong password. */
export async function verifyAgainstDummy(password: string): Promise<false> {
  await verifyPassword(password, await (dummyHash ??= hashPassword(randomBytes(16).toString('hex'))));
  return false;
}
