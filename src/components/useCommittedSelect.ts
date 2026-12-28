import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from 'react';

/** The parts of a key press that decide whether it steps a closed select. */
export interface KeyPress {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

const STEP_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

/**
 * True for a key that moves a closed native select to another option and fires `change` at once
 * (Windows and Linux; Firefox everywhere): the arrows, Home, End, Page Up and Down, and type-ahead
 * letters. Space and Alt+Down open the list instead, and Enter is the commit.
 */
export function isStepKey({ key, altKey, ctrlKey, metaKey }: KeyPress): boolean {
  if (altKey || ctrlKey || metaKey) return false;
  return STEP_KEYS.has(key) || (key.length === 1 && key !== ' ');
}

/**
 * The decisions behind `useCommittedSelect`, free of React and the DOM. A `change` that a step key
 * caused arrives in the same task as its keydown, before any timer, so a flag cleared by the next
 * timer tells a keyboard step (hold it) from a pick in the open list or by pointer (commit it).
 */
export class SelectCommitter {
  private stepping = false;
  private sent: string | null = null;

  constructor(private readonly later: (fn: () => void) => void = (fn) => void setTimeout(fn)) {}

  /** Call on keydown. True when the key commits the shown option (Enter). */
  keyDown(press: KeyPress): boolean {
    if (press.key === 'Enter') return true;
    if (isStepKey(press)) {
      this.stepping = true;
      this.later(() => {
        this.stepping = false;
      });
    }
    return false;
  }

  /** Call on change. True when the change is a committed choice rather than a keyboard step. */
  changeCommits(): boolean {
    return !this.stepping;
  }

  /** True when `value` should be sent: it differs from the one in force and was not just sent. */
  shouldSend(value: string, applied: string): boolean {
    if (value === applied || value === this.sent) return false;
    this.sent = value;
    return true;
  }

  /** Call when the value in force changes: whatever was sent has landed (or been overtaken). */
  settled(): void {
    this.sent = null;
  }
}

/**
 * A native select that applies its choice when the choice is committed, not on every change: a pick
 * from the open list (pointer or keyboard) applies at once, while the arrow keys on the closed select
 * only move through the options, and Enter or leaving the select applies the one shown. Applying on
 * every change would navigate on the first arrow key, so a keyboard user on Windows or Linux could
 * never reach the third option.
 *
 * `applied` is the value in force (from the URL); the select follows it when it changes, without
 * remounting, so focus stays on the select after the page updates. `commit` sends the form.
 * Spread the result onto the <select>.
 *
 * A choice made before this script ran is applied when it starts: on a slow connection that is seconds
 * after the page appears, the browser shows the choice, and its `change` reached nobody. (A keyboard
 * step in progress at that moment is applied too: nothing tells it from a pick.) That holds for a page
 * the visitor opened, not one they came back to or reloaded: there a browser may put the choice from
 * the earlier visit back into the select, and applying that would undo their Back, so the select is put
 * back to the value in force. The select asks browsers not to restore it (`autocomplete="off"`), since
 * it shows what the URL says.
 */
export function useCommittedSelect(applied: string, commit: (select: HTMLSelectElement) => void) {
  const committerRef = useRef<SelectCommitter | null>(null);
  const committer = () => (committerRef.current ??= new SelectCommitter());
  const [value, setValue] = useState(applied);
  const [seen, setSeen] = useState<string | null>(applied);
  if (seen !== applied) {
    setSeen(applied);
    setValue(applied);
  }
  useEffect(() => committerRef.current?.settled(), [applied]);
  // Next.js keeps a page the visitor leaves, hidden, and shows it again on return with its state. A choice
  // whose page never arrived (they clicked through to another page first) would then still show in the
  // select, over a list in the old order. Forgetting what was seen makes the next render put the select
  // back to the value in force (the reset-on-hide pattern of Next.js's guide to preserving UI state).
  useLayoutEffect(() => () => setSeen(null), []);

  const send = (select: HTMLSelectElement) => {
    if (!committer().shouldSend(select.value, applied)) return false;
    commit(select);
    return true;
  };

  const ref = useRef<HTMLSelectElement>(null);
  const takenOver = useRef(false);
  useEffect(() => {
    // Once per select, not once per showing: Next.js keeps a page while the visitor is on another and runs
    // its effects again on return, when a choice whose page never arrived may still be in the select.
    if (takenOver.current) return;
    takenOver.current = true;
    // React leaves a select's choice alone when it takes over the server's HTML, so the DOM still has it.
    const select = ref.current;
    if (!select || select.value === applied) return;
    if (!openedAfresh()) select.value = applied;
    else if (send(select)) setValue(select.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the script takes the select over
  }, []);

  return {
    ref,
    autoComplete: 'off' as const,
    value,
    onKeyDown: (event: KeyboardEvent<HTMLSelectElement>) => {
      // Enter that applies a stepped-to option does only that: on Linux, Enter would also open the list.
      if (committer().keyDown(event) && send(event.currentTarget)) event.preventDefault();
    },
    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
      setValue(event.currentTarget.value);
      if (committer().changeCommits()) send(event.currentTarget);
    },
    onBlur: (event: FocusEvent<HTMLSelectElement>) => send(event.currentTarget),
  };
}

/** True when the document was opened by a link or an address, not by Back, Forward or a reload. */
function openedAfresh(): boolean {
  const [load] = performance.getEntriesByType('navigation');
  return load instanceof PerformanceNavigationTiming && load.type === 'navigate';
}
