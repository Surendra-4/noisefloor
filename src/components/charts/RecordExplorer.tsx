'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { edgeSafeStyle } from './domain';
import { dipPath, RECORD_SLOT, slotCentre, slotStyle } from './record-geometry';
import type { RecordTarget } from './RecordLine';
import styles from './RecordLine.module.css';

/** How far from a dip, in px, a pointer still names it (slots are 2–8px wide). */
const REACH = 12;

const noSubscribe = () => () => {};

/**
 * Opens the closed disclosures around a test-items row, and the row's own prompt, so a fragment link
 * to it lands on something visible. Returns the row, or null when the fragment is not an item row.
 */
function revealRow(fragment: string): { row: HTMLElement; wasHidden: boolean } | null {
  if (!fragment.startsWith('item-')) return null;
  const row = document.getElementById(fragment);
  if (!row) return null;
  let wasHidden = false;
  for (let d = row.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
    if (!d.open) {
      d.open = true;
      wasHidden = true;
    }
  }
  const prompt = row.querySelector('details');
  if (prompt) prompt.open = true;
  return { row, wasHidden };
}

/**
 * The model page's layer over a server-drawn record line: one link per failed answer. Pointing near a
 * dip names its question; the links form one tab stop (roving tabindex) and the left and right arrow
 * keys move between them, each announced by its name; Enter or a click opens the question's row.
 * Without JavaScript the links still work and carry native tooltips.
 */
export function RecordExplorer({ targets, count }: { targets: RecordTarget[]; count: number }) {
  const group = useRef<HTMLSpanElement>(null);
  const hintId = useId();
  // The target whose name is shown, and whether a pointer or the keyboard reached it.
  const [active, setActive] = useState<{ at: number; by: 'pointer' | 'keys' } | null>(null);
  // The one link in the tab order.
  const [stop, setStop] = useState(0);
  // Server HTML keeps native tooltips; once hydrated, the drawn tooltip replaces them.
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

  // Arriving on, or moving to, an item's fragment (from a results row elsewhere): show that row and put
  // focus on its question, as following a dip here does. Only for an item fragment, and on arrival only
  // while nothing else has focus, so a plain visit never moves focus.
  useEffect(() => {
    const onHash = (arriving: boolean) => {
      const found = revealRow(decodeURIComponent(window.location.hash.slice(1)));
      if (!found) return;
      if (found.wasHidden) found.row.scrollIntoView({ block: 'start' });
      const focused = document.activeElement;
      if (arriving && focused && focused !== document.body) return;
      found.row.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
    };
    onHash(true);
    const onChange = () => onHash(false);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const links = () => Array.from(group.current?.querySelectorAll<HTMLAnchorElement>('a[data-target]') ?? []);

  /** The failed answer nearest the pointer, or null when none is within reach. */
  const nearest = (clientX: number): number | null => {
    const box = group.current?.getBoundingClientRect();
    if (!box || box.width === 0 || count === 0) return null;
    const slot = box.width / count;
    const reach = Math.max(REACH, slot / 2);
    let best: number | null = null;
    let bestDistance = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const distance = Math.abs(box.left + (targets[i].index + 0.5) * slot - clientX);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
    return bestDistance <= reach ? best : null;
  };

  /** With keyboard focus still on a target, its name comes back when the pointer moves away. */
  const fallback = () =>
    group.current?.contains(document.activeElement) ? ({ at: stop, by: 'keys' } as const) : null;

  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType === 'touch') return; // a tap opens the question directly
    const at = nearest(e.clientX);
    setActive(at === null ? fallback() : { at, by: 'pointer' });
  };

  // A click near a dip, not on its narrow link, opens that dip's question.
  const onClick = (e: MouseEvent<HTMLSpanElement>) => {
    if (e.target instanceof Element && e.target.closest('a')) return;
    const at = nearest(e.clientX);
    if (at !== null) links()[at]?.click();
  };

  const move = (to: number) => {
    setStop(to);
    setActive({ at: to, by: 'keys' });
    links()[to]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLAnchorElement>, i: number) => {
    const last = targets.length - 1;
    if (e.key === 'ArrowRight') move(Math.min(last, i + 1));
    else if (e.key === 'ArrowLeft') move(Math.max(0, i - 1));
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(last);
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  };

  const onBlur = (e: FocusEvent<HTMLAnchorElement>) => {
    if (!group.current?.contains(e.relatedTarget as Node | null)) setActive(null);
  };

  // Before the browser follows the fragment: open the row so it can scroll to it, then hand focus to the
  // row's prompt so the next key press carries on from the question.
  const follow = (t: RecordTarget) => {
    if (!t.href.startsWith('#')) return;
    const found = revealRow(decodeURIComponent(t.href.slice(1)));
    if (!found) return;
    requestAnimationFrame(() => found.row.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true }));
  };

  const shown = active ? targets[active.at] : null;

  return (
    <span
      ref={group}
      className={styles.explore}
      role="group"
      aria-label={`Failed answers in this run: ${targets.length}`}
      aria-describedby={hintId}
      data-pointing={active?.by === 'pointer' ? '' : undefined}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setActive(fallback())}
      onClick={onClick}
    >
      {targets.map((t, i) => (
        <a
          key={t.itemId}
          href={t.href}
          data-target=""
          data-active={active?.at === i ? '' : undefined}
          className={styles.target}
          style={slotStyle(t.index, count)}
          tabIndex={i === stop ? 0 : -1}
          aria-label={`Answer failed: ${t.name}`}
          title={hydrated ? undefined : t.name}
          onFocus={() => {
            setStop(i);
            setActive({ at: i, by: 'keys' });
          }}
          onBlur={onBlur}
          onKeyDown={(e) => onKeyDown(e, i)}
          onClick={() => follow(t)}
        />
      ))}
      {shown ? (
        <>
          <svg
            className={styles.exploreDip}
            viewBox={`0 0 ${count * RECORD_SLOT} 28`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={dipPath(shown.index, shown.failed)} />
          </svg>
          <span className={styles.tip} style={edgeSafeStyle(slotCentre(shown.index, count) / 100)} aria-hidden="true">
            <span className={styles.tipTitle}>{shown.title}</span>
            <span>{shown.excerpt}</span>
            <span className={styles.tipHint}>
              {active?.by === 'keys' ? 'Enter opens it · ← → for the others' : 'Click to open it under Questions'}
            </span>
          </span>
        </>
      ) : null}
      <span id={hintId} className="visually-hidden">
        Use the left and right arrow keys to move between the failed answers, and Enter to open one in the questions
        list below.
      </span>
    </span>
  );
}
