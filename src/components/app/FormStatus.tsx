import type { ReactNode } from 'react';
import { Callout } from '@/components/Callout';

/**
 * The confirmation an action leaves behind, announced politely: the shared small callout in the
 * no-change variant, the counterpart of FormError (its shape and the hidden word "Done" carry the
 * meaning, never colour alone).
 */
export function FormStatus({ children }: { children: ReactNode }) {
  return (
    <Callout variant="ok" word="Done" size="sm" as="div" role="status">
      <p>{children}</p>
    </Callout>
  );
}

/**
 * A failed submit's form-level message for a form that moves focus to the problem
 * (`useActionForm(action, { focusOnFailure: true })`): FormError's callout, which can take focus.
 * It is not an alert: focus lands on it, or on the first invalid field it sums up, and that is what
 * announces it, once.
 */
export function FormFailure({ children }: { children: ReactNode }) {
  return (
    <div tabIndex={-1} data-form-failure="" style={{ borderRadius: 'var(--radius-md)' }}>
      <Callout variant="changed" size="sm" word="Error" as="div">
        <div>{children}</div>
      </Callout>
    </div>
  );
}
