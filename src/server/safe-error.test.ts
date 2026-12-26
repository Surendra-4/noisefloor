import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describe, expect, test } from 'vitest';
import { safeErrorSummary } from './safe-error';

const PRIVATE = 'reader@example.com\nat the end of a private model reply\n    at more of it';

/** What another bundle's copy of drizzle-orm throws: the same fields, a different class. */
class ForeignQueryError extends Error {
  constructor(readonly query: string, readonly params: unknown[], cause?: Error) {
    super(`Failed query: ${query}\nparams: ${params}`, { cause });
  }
}

describe('safeErrorSummary', () => {
  test('an ordinary error gives its name and first stack frame, not its message', () => {
    const summary = safeErrorSummary(new TypeError('secret detail'));
    expect(summary).toMatch(/^TypeError at .*safe-error\.test\.ts:\d+:\d+\)?$/);
    expect(summary).not.toContain('secret');
  });

  test('a message line that looks like a stack frame is not taken for one', () => {
    const summary = safeErrorSummary(new Error(PRIVATE));
    expect(summary).toMatch(/^Error at .*safe-error\.test\.ts:\d+:\d+\)?$/);
    expect(summary).not.toMatch(/private|more of it|reader/);
  });

  test('a stack that does not hold the message gives the name alone', () => {
    const err = new Error('new message');
    err.stack = `Error: ${PRIVATE}\n    at real (file.js:1:1)`;
    expect(safeErrorSummary(err)).toBe('Error');
  });

  test.each([
    ['drizzle', DrizzleQueryError],
    ['another copy of drizzle', ForeignQueryError],
  ])('a query error from %s gives the driver message, never the query or its parameters', (_, QueryError) => {
    const cause = new Error('SQLITE_CONSTRAINT: FOREIGN KEY constraint failed');
    expect(safeErrorSummary(new QueryError('insert into samples', [PRIVATE], cause))).toBe(`database error: Error: ${cause.message}`);
    expect(safeErrorSummary(new QueryError('insert into samples', [PRIVATE]))).toBe('database error');
  });

  test('a thrown value that is not an error gives its type only', () => {
    expect(safeErrorSummary('secret')).toBe('non-error thrown (string)');
    expect(safeErrorSummary(undefined)).toBe('non-error thrown (undefined)');
  });
});
