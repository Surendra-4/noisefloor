import { DrizzleQueryError } from 'drizzle-orm/errors';

/**
 * An error as one log line that is safe to print where others can read it (CI logs of a public
 * repository). Messages can carry private data: drizzle prints every query parameter, which for
 * a sample insert means model replies. So the line holds the error's name and where it was thrown,
 * and for a database error the driver's own message (e.g. "SQLITE_CONSTRAINT: FOREIGN KEY
 * constraint failed"), never the query or its parameters.
 */
export function safeErrorSummary(err: unknown): string {
  if (err instanceof DrizzleQueryError) {
    const cause = err.cause;
    return cause ? `database error: ${cause.name}: ${cause.message}` : 'database error';
  }
  if (!(err instanceof Error)) return `non-error thrown (${typeof err})`;
  // The first stack frame is a file location, which carries no data.
  const at = err.stack?.split('\n').find((line) => line.trimStart().startsWith('at '));
  return at ? `${err.name} ${at.trim()}` : err.name;
}
