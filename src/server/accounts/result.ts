import type { z } from 'zod';

/** What every account and auth action returns; shaped for `useActionState`. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** A failure whose message is written for the user and safe to show as is. Anything else is a bug and propagates. */
export class UserError extends Error {
  override name = 'UserError';
  /** Set by a subclass when the message belongs to one form field: the form then marks that field. */
  readonly field?: string;
}

export function ok(): ActionResult;
export function ok<T>(data: T): ActionResult<T>;
export function ok<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

export function fail(error: string, fieldErrors?: Record<string, string>): { ok: false; error: string; fieldErrors?: Record<string, string> } {
  return fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error };
}

/** Validates FormData against a schema, returning the data or a result with the first message per field. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  form: FormData,
): { data: z.output<S>; failure?: never } | { data?: never; failure: ReturnType<typeof fail> } {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (parsed.success) return { data: parsed.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? '');
    fieldErrors[field] ??= issue.message;
  }
  return { failure: fail('Check the highlighted fields.', fieldErrors) };
}

/** Runs a service call and turns a `UserError` into a failed result, on its field when it names one. */
export async function attempt<T>(fn: () => Promise<T>): Promise<{ value: T; failure?: never } | { value?: never; failure: ReturnType<typeof fail> }> {
  try {
    return { value: await fn() };
  } catch (err) {
    if (err instanceof UserError) {
      return { failure: err.field ? fail('Check the highlighted fields.', { [err.field]: err.message }) : fail(err.message) };
    }
    throw err;
  }
}
