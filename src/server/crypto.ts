import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) throw new Error('ENCRYPTION_KEY is not set. Generate one with: openssl rand -base64 32');
  const key = Buffer.from(raw, 'base64');
  // The message names the expected shape only; the value itself must never reach a log.
  if (key.length !== 32) throw new Error(`ENCRYPTION_KEY must be 32 bytes encoded as base64 (it decodes to ${key.length} bytes).`);
  return key;
}

/** AES-256-GCM under ENCRYPTION_KEY. Returns base64(iv | tag | ciphertext). */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

/** Inverse of `encryptSecret`. Throws if the value was tampered with or encrypted under another key. */
export function decryptSecret(stored: string): string {
  const data = Buffer.from(stored, 'base64');
  if (data.length < IV_BYTES + TAG_BYTES) throw new Error('Encrypted value is truncated.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, IV_BYTES));
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
}

/** 32 random bytes, base64url: session cookies and emailed tokens. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens are stored only as this digest, so a database leak does not hand out live sessions or links. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
