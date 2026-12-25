import { expect, test } from 'vitest';
import { safeNext } from './current-user';

test.each([
  ['/monitors', '/monitors'],
  ['/monitors/abc?tab=runs#latest', '/monitors/abc?tab=runs#latest'],
  ['/a/../b', '/b'],
  // Percent-encoded CR/LF stays encoded inside the path, so it cannot split a header.
  ['/%0d%0aSet-Cookie:x', '/%0d%0aSet-Cookie:x'],
  // An encoded slash is not a path separator to the URL parser, so this stays a local path.
  ['/%2f/evil.com', '/%2f/evil.com'],
])('keeps same-site path %s', (input, expected) => expect(safeNext(input)).toBe(expected));

test.each([
  'https://evil.example',
  '//evil.example',
  '/\\evil.example',
  '\\\\evil.example',
  'javascript:alert(1)',
  'monitors',
  '/\tevil',
  '',
  null,
  undefined,
  // Dot segments that collapse into a protocol-relative URL once normalised.
  '/.//evil.com',
  '/..//evil.com',
  '/a/..//evil.com',
  '/%2e//evil.com',
  '/%2E%2E//evil.com',
  '/a/%2e%2e//evil.com',
  // Backslashes, which the URL parser treats as slashes.
  '/.\\/evil.com',
  '/a/..\\\\evil.com',
  '/a/../\\evil.com',
])(
  'rejects %s',
  (input) => expect(safeNext(input)).toBeNull(),
);
