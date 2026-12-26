/**
 * An error as one log line that is safe to print where others can read it (CI logs of a public
 * repository). Messages can carry private data: drizzle prints every query parameter, which for
 * a sample insert means model replies. So the line holds the error's name and where it was thrown,
 * and for a database error the driver's own message (e.g. "SQLITE_CONSTRAINT: FOREIGN KEY
 * constraint failed"), never the query or its parameters.
 */
export function safeErrorSummary(err: unknown): string {
  if (!(err instanceof Error)) return `non-error thrown (${typeof err})`;
  // DrizzleQueryError, known by its fields: `instanceof` fails when the error comes from another
  // bundle's copy of drizzle-orm, as it can in `src/instrumentation.ts`.
  if ('query' in err && 'params' in err) {
    const { cause } = err;
    return cause instanceof Error ? `database error: ${cause.name}: ${cause.message}` : 'database error';
  }
  const at = firstFrame(err);
  return at ? `${err.name} ${at}` : err.name;
}

/**
 * The first stack frame: a file location, which carries no data. The stack starts with the message,
 * and a line of that can start with "at " too, so the search begins after it. A stack that does not
 * hold the message (it was changed later) gives no frame, as nothing marks where its own ends.
 */
function firstFrame({ stack = '', message }: Error): string | undefined {
  const start = stack.indexOf(message);
  if (start === -1) return undefined;
  const lines = stack.slice(start + message.length).split('\n');
  return lines.find((line) => line.trimStart().startsWith('at '))?.trim();
}
