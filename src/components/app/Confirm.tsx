'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/Button';
import { Panel } from '@/components/Panel';
import buttonStyles from '@/components/Button.module.css';
import type { ActionResult } from '@/server/accounts/result';
import { FormFailure, FormStatus } from './FormStatus';
import { useActionForm } from './useActionForm';
import styles from './Confirm.module.css';

/** Space kept between a floating panel and the viewport edge, in px (the phone gutter). */
const EDGE = 16;

export interface ConfirmProps {
  /** The control that opens the confirmation; names the action, e.g. "Delete key". */
  trigger: string;
  /**
   * Optional accessible name for the trigger when its words need context in a list of rows, e.g.
   * "Delete Local test key" for a visible "Delete". Start it with the visible words.
   */
  triggerLabel?: string;
  /** What will happen, said plainly. */
  children: ReactNode;
  /** The button that does it: verb and object, no article, e.g. "Delete key". */
  confirmLabel: string;
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  /** Hidden fields sent with the action. */
  fields: Record<string, string>;
  /**
   * Visible fields sent with the action, under the message (e.g. a password the action asks for).
   * Receives the last submit's error for a field name, to pass to `<Field error>`.
   */
  inputs?: (fieldError: (name: string) => string | undefined) => ReactNode;
  /** Red for deletions (the trigger's words and the confirming button); blue for reversible-but-significant actions. */
  tone?: 'destructive' | 'primary';
  /** Shown in place of the confirmation after success, for actions that leave the item in place. */
  done?: ReactNode;
  /**
   * Which edge of the trigger the panel lines up with from 640px: `start` (default) or `end`, for a
   * trigger at the right of a row. Phones always open from the start edge.
   */
  align?: 'start' | 'end';
}

/**
 * An inline confirmation built on <details>, so it opens without JavaScript and needs no modal:
 * the explanation and the confirming button appear in a panel right under the control that asked
 * for them. The panel floats over what follows, so the row of buttons it opens from never reflows.
 * With JavaScript it also stays inside the viewport and closes on Escape or a click outside.
 */
export function Confirm({ trigger, triggerLabel, children, confirmLabel, action, fields, inputs, tone = 'destructive', done, align = 'start' }: ConfirmProps) {
  const details = useRef<HTMLDetailsElement>(null);
  const float = useRef<HTMLDivElement>(null);
  const { state, pending, fieldError, form, reset } = useActionForm(action, { focusOnFailure: true });

  useEffect(() => {
    const el = details.current;
    const box = float.current;
    if (!el || !box) return;

    // Shift the panel sideways when its natural place would cross the viewport edge. The natural place
    // comes from layout (offsetLeft/offsetWidth ignore the shift itself), so repeated calls never drift.
    const place = () => {
      let shift = 0;
      if (el.open) {
        const left = el.getBoundingClientRect().left + box.offsetLeft;
        const right = left + box.offsetWidth;
        const max = document.documentElement.clientWidth - EDGE;
        if (right > max) shift = max - right;
        if (left + shift < EDGE) shift = EDGE - left;
      }
      if (shift !== 0) box.style.setProperty('--confirm-shift', `${Math.round(shift)}px`);
      else box.style.removeProperty('--confirm-shift');
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && el.open) closeDetails(el, el.contains(document.activeElement));
    };
    const onPointer = (event: PointerEvent) => {
      if (el.open && event.target instanceof Node && !el.contains(event.target)) closeDetails(el, false);
    };

    // Re-place after any change of the page's size, once layout is done (a window resize, or the page
    // reflowing). Its first call also places a panel opened before this script ran.
    const resize = new ResizeObserver(() => place());

    el.addEventListener('toggle', place);
    resize.observe(document.documentElement);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      el.removeEventListener('toggle', place);
      resize.disconnect();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  return (
    // suppressHydrationWarning: a browser can open the <details> before hydration (a fragment link into
    // it), and `open` is the browser's to set. Closing clears the last result, so the panel opens fresh.
    <details
      ref={details}
      className={styles.confirm}
      data-tone={tone}
      data-align={align}
      suppressHydrationWarning
      onToggle={(event) => {
        if (!event.currentTarget.open) reset();
      }}
    >
      <summary className={buttonStyles.button} data-variant="secondary" data-size="md" aria-label={triggerLabel}>
        {trigger}
      </summary>
      <div ref={float} className={styles.float}>
        <Panel as="div" className={styles.panel}>
          {state?.ok && done ? (
            <FormStatus>{done}</FormStatus>
          ) : (
            <form {...form} className={styles.form} noValidate={inputs ? true : undefined}>
              <div className={styles.message}>{children}</div>
              {state && !state.ok ? <FormFailure>{state.error}</FormFailure> : null}
              {Object.entries(fields).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              {inputs ? inputs(fieldError) : null}
              <div className={styles.actions}>
                <Button type="submit" variant={tone} loading={pending}>
                  {confirmLabel}
                </Button>
                <Button variant="quiet" onClick={() => closeDetails(details.current, true)} disabled={pending}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Panel>
      </div>
    </details>
  );
}

/** Closes the confirmation; `refocus` returns focus to its trigger (after Cancel or Escape from inside). */
function closeDetails(el: HTMLDetailsElement | null, refocus: boolean) {
  if (!el?.open) return;
  el.open = false;
  if (refocus) el.querySelector('summary')?.focus();
}
