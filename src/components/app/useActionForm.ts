'use client';

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react';
import type { ActionResult } from '@/server/accounts/result';
import { orConnectionError, type FormAction } from './connection';

export interface ActionFormOptions {
  /**
   * After a failed submit, move focus to the first invalid field, or to the form's error message
   * (render it with `FormFailure`, which can take focus) when no field is marked. The submit button is
   * disabled while the action runs, which drops focus to the page; this puts it back on the problem.
   */
  focusOnFailure?: boolean;
}

/** Selector for the form-level message `FormFailure` renders. */
export const FORM_FAILURE_SELECTOR = '[data-form-failure]';

/**
 * `useActionState` for a server action returning `ActionResult`, with one change: React resets a
 * form after every action, which would wipe what the user typed when the server rejects it. With
 * JavaScript, submission goes through `onSubmit` instead, so fields keep their values on failure,
 * including when the connection is lost: that comes back as a failed result like any other.
 * Without JavaScript, `action` posts the form as usual.
 *
 * Spread `form` onto the <form>. For a form that stays on the page after success, also pass
 * `key={formKey}`: it changes on each success, so the form remounts with every field cleared,
 * controlled or not (a native reset would leave controlled radios and selects out of step).
 * `reset()` hides the last result (for a panel that closes) until the next submit brings a new one.
 */
export function useActionForm<T>(action: FormAction<T>, { focusOnFailure = false }: ActionFormOptions = {}) {
  // The server draws the form with the action itself, which is what lets it post without JavaScript.
  const send: FormAction<T> = typeof window === 'undefined' ? action : orConnectionError(action);
  const [result, dispatch, pending] = useActionState(send, null);
  const ref = useRef<HTMLFormElement>(null);
  const [generation, setGeneration] = useState({ seen: result, successes: 0 });
  if (generation.seen !== result) setGeneration({ seen: result, successes: generation.successes + (result?.ok ? 1 : 0) });
  const [cleared, setCleared] = useState<ActionResult<T> | null>(null);
  const state = result !== null && result === cleared ? null : result;

  useEffect(() => {
    if (!focusOnFailure || !state || state.ok) return;
    const form = ref.current;
    const target = form?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form?.querySelector<HTMLElement>(FORM_FAILURE_SELECTOR);
    target?.focus();
  }, [state, focusOnFailure]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(data));
  };

  return {
    state,
    pending,
    formKey: generation.successes,
    /** The message for one field, when the last submit failed on it. */
    fieldError: (name: string) => (state && !state.ok ? state.fieldErrors?.[name] : undefined),
    reset: () => setCleared(result),
    form: { ref, action: dispatch, onSubmit },
  };
}
