import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-secrets.sh', import.meta.url));

/** Runs the check in a new repository that tracks `files`. */
function check(files: Record<string, string>) {
  const cwd = mkdtempSync(join(tmpdir(), 'check-secrets-'));
  execFileSync('git', ['init', '-q'], { cwd });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
  execFileSync('git', ['add', '-A', '-f'], { cwd });
  const { status, stdout, stderr } = spawnSync('bash', [script], { cwd, encoding: 'utf8' });
  return { status, output: stdout + stderr };
}

// Put together here, so that this file holds nothing the check would report.
const a = (length: number) => 'aB3'.repeat(length).slice(0, length);
const A = (length: number) => 'B3C'.repeat(length).slice(0, length);

it.each([
  ['Google', `AIza${a(35)}`],
  ['OpenAI', `sk-proj-${a(60)}`],
  ['Groq', `gsk_${a(52)}`],
  ['xAI', `xai-${a(80)}`],
  ['Resend', `re_${a(8)}_${a(24)}`],
  ['GitHub', `ghp_${a(36)}`],
  ['GitHub', `github_pat_${a(22)}_${a(59)}`],
  ['JSON Web Token', `eyJ${a(20)}.eyJ${a(40)}.${a(86)}`],
  ['private key', ['-----BEGIN', 'PRIVATE KEY-----'].join(' ')],
  ['Slack', `https://hooks.slack.com/services/T${A(9)}/B${A(9)}/${a(24)}`],
])('finds a %s secret and does not print it', (kind, secret) => {
  const { status, output } = check({ 'config.ts': `\nexport const value = '${secret}';\n` });
  expect(status).toBe(1);
  expect(output).toContain('config.ts:2 looks like a real secret');
  expect(output).toContain(kind);
  expect(output).not.toContain(secret);
});

const hex = (length: number) => '3f9a0c'.repeat(length).slice(0, length);

it.each([
  ['a base64 value', `ENCRYPTION_KEY=${a(43)}=`],
  ['a hex value', `CRON_SECRET=${hex(64)}`],
  ['a quoted value with spaces around the sign', `const MISTRAL_API_KEY = '${a(24)}';`],
  ['a value after a harmless one on the same line', `FIRST_TOKEN=paste-the-token-you-were-given SECOND_TOKEN="${a(40)}"`],
])('finds %s given to a secret name and does not print it', (_, text) => {
  const { status, output } = check({ 'notes.md': `\n${text}\n` });
  expect(output).toContain('notes.md:2 looks like a real secret');
  expect(output).not.toContain(a(24));
  expect(output).not.toContain(hex(24));
  expect(status).toBe(1);
});

it('accepts placeholders, empty values, references and other names', () => {
  const { status, output } = check({
    'DEPLOY.md': 'BACKUP_PASSPHRASE=paste-the-other-base64-value\nDATABASE_AUTH_TOKEN=$(turso db tokens create noisefloor-restored)\n',
    '.env.example': 'ENCRYPTION_KEY=\n# GROQ_API_KEY=\n',
    'ci.yml': `ENCRYPTION_KEY: ${'A'.repeat(43)}=\nCRON_SECRET: \${{ secrets.CRON_SECRET }}\n`,
    'zero.sh': `ENCRYPTION_KEY=${'0'.repeat(64)}\n`,
    'hash.txt': `integrity=${a(64)}\ncommit=${hex(40)}\n`,
  });
  expect(output).toContain('No secrets found');
  expect(status).toBe(0);
});

it('accepts the short invented keys the tests use, and words that only look like a prefix', () => {
  const { status, output } = check({ 'keys.test.ts': `'sk-proj-abcdefghijklmnop9876' 'AIzaSyExampleKey1234' 'task-${a(40)}'` });
  expect(output).toContain('No secrets found');
  expect(status).toBe(0);
});

it('refuses a tracked .env file, but not the example', () => {
  expect(check({ '.env.example': 'KEY=' }).status).toBe(0);
  const { status, output } = check({ '.env.local': 'KEY=1' });
  expect(status).toBe(1);
  expect(output).toContain('.env.local');
});
