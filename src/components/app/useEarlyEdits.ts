'use client';

import { useId, useState, useSyncExternalStore } from 'react';

/** What a visitor changed in a form before its script was ready: the control's `data-path`, or its name, to its value. */
export type EarlyEdits = ReadonlyMap<string, string>;

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** A control's value when it is no longer the one the server sent; null when it is. */
export function editedValue(control: Control): string | null {
  if ('options' in control) {
    const chosen = control.options[control.selectedIndex];
    return chosen && !chosen.defaultSelected ? chosen.value : null;
  }
  if ('checked' in control && control.type === 'radio') return control.checked && !control.defaultChecked ? control.value : null;
  // A textarea reports its line breaks as \n whatever the server's text used.
  return control.value !== control.defaultValue.replace(/\r\n?/g, '\n') ? control.value : null;
}

/**
 * The edits found so far in each form. React may start on a form, stop for a key press and start again, and
 * the first start has by then put pre-filled textareas back to the server's text.
 */
const found = new WeakMap<HTMLElement, Map<string, string>>();

function readEdits(form: HTMLElement): EarlyEdits {
  const edits = found.get(form) ?? new Map<string, string>();
  // Passwords and keys are left out: those boxes are uncontrolled, so they keep their text without this.
  for (const control of form.querySelectorAll<Control>('input:not([type="password"]), textarea, select')) {
    const at = control.dataset.path ?? control.name;
    const value = editedValue(control);
    if (at && value !== null) edits.set(at, value);
  }
  found.set(form, edits);
  return edits;
}

const noSubscribe = () => () => {};

/**
 * Keeps what a visitor enters in a form before its script is ready. On a slow connection that takes seconds,
 * and React then takes the form over without reading it: a controlled field goes back to the value its state
 * started with at the next render, and a pre-filled textarea at once. This reads the form just before that,
 * and hands `adopt` the changes to put into state.
 *
 * Only forms with controlled fields need it; an uncontrolled field keeps its text by itself. `adopt` runs
 * during render, at most once, so it may only set the calling component's own state. Put `id` on the <form>.
 * `ready` is false until the script runs the form.
 */
export function useEarlyEdits(adopt: (edits: EarlyEdits) => void): { id: string; ready: boolean } {
  const id = useId();
  // False on the server and while React takes over its HTML; true at once in a form the browser itself drew,
  // which has no early edits (and may share the document with another form the router keeps hidden).
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const [early, setEarly] = useState<EarlyEdits | null>(() => {
    const form = ready || typeof document === 'undefined' ? null : document.getElementById(id);
    return form ? readEdits(form) : null;
  });
  // Not on the first render, which has to match the server's HTML.
  if (early && ready) {
    setEarly(null);
    if (early.size > 0) adopt(early);
  }
  return { id, ready };
}
