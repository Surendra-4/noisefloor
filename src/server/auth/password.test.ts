import { expect, test } from 'vitest';
import { hashLimits, hashPassword, verifyAgainstDummy, verifyPassword } from './password';

test('hashes verify only with the right password and carry their parameters', async () => {
  const hash = await hashPassword('correct horse battery');
  expect(hash).toMatch(/^scrypt\$16384\$8\$5\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  expect(await verifyPassword('correct horse battery', hash)).toBe(true);
  expect(await verifyPassword('correct horse batterz', hash)).toBe(false);
  expect(await hashPassword('correct horse battery')).not.toBe(hash);
});

test('verifies hashes made with other stored parameters', async () => {
  const hash = await hashPassword('correct horse battery');
  const [, , , , salt] = hash.split('$');
  const { scryptSync } = await import('node:crypto');
  const cheap = scryptSync('correct horse battery', Buffer.from(salt, 'base64'), 64, { N: 1024, r: 8, p: 1 }).toString('base64');
  expect(await verifyPassword('correct horse battery', `scrypt$1024$8$1$${salt}$${cheap}`)).toBe(true);
});

test('unicode passwords are normalised', async () => {
  const hash = await hashPassword('caf\u00e9-password');
  expect(await verifyPassword('cafe\u0301-password', hash)).toBe(true);
});

test('rejects unknown formats and runs the dummy check', async () => {
  await expect(verifyPassword('x', 'bcrypt$whatever')).rejects.toThrow(/format/);
  expect(await verifyAgainstDummy('anything')).toBe(false);
});

test('caps concurrent hashes per process and refuses beyond a short queue', async () => {
  const { concurrent, queued } = hashLimits;
  const results = await Promise.allSettled(Array.from({ length: concurrent + queued + 2 }, () => hashPassword('correct horse battery')));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(concurrent + queued);
  const refused = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  expect(refused).toHaveLength(2);
  expect(String(refused[0].reason)).toMatch(/busy/);
  // Slots are released: a later hash still works.
  await expect(hashPassword('correct horse battery')).resolves.toMatch(/^scrypt\$/);
});
