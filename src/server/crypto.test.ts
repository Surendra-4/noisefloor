import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { decryptSecret, encryptSecret } from './crypto';

const key = randomBytes(32).toString('base64');

describe('secret encryption', () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = key;
  });
  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
  });

  test('round-trips and uses a fresh IV each time', () => {
    const a = encryptSecret('sk-test-1234');
    const b = encryptSecret('sk-test-1234');
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe('sk-test-1234');
    expect(Buffer.from(a, 'base64').length).toBe(12 + 16 + 'sk-test-1234'.length);
  });

  test('detects tampering with ciphertext, tag or IV', () => {
    const stored = Buffer.from(encryptSecret('sk-test-1234'), 'base64');
    for (const offset of [0, 12, stored.length - 1]) {
      const copy = Buffer.from(stored);
      copy[offset] ^= 1;
      expect(() => decryptSecret(copy.toString('base64'))).toThrow();
    }
    expect(() => decryptSecret(stored.subarray(0, 20).toString('base64'))).toThrow(/truncated/);
  });

  test('fails under a different key', () => {
    const stored = encryptSecret('sk-test-1234');
    process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
    expect(() => decryptSecret(stored)).toThrow();
  });

  test('missing or malformed keys give a clear error that does not echo the key', () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encryptSecret('x')).toThrow(/ENCRYPTION_KEY is not set/);
    const short = randomBytes(16).toString('base64');
    process.env.ENCRYPTION_KEY = short;
    let message = '';
    try {
      encryptSecret('x');
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toMatch(/must be 32 bytes.*16 bytes/);
    expect(message).not.toContain(short);
  });
});
