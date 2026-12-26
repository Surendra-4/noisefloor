'use client';

import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useEffectEvent, useRef, type ReactNode } from 'react';

/**
 * The phone menu: a native <details>, so it opens without JavaScript. With JavaScript it also
 * closes after navigation, on Escape, on a press outside it and when focus moves on past it. A tap during
 * load can open it before hydration, so its `open` attribute is allowed to differ from the server's (React
 * never sets it here).
 */
export function MobileMenu({ className, summaryClassName, summaryVariant, summary, children }: {
  className?: string;
  summaryClassName?: string;
  /** Styles the summary as a Button variant (with Button.module.css's .button class). */
  summaryVariant?: 'secondary';
  summary: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      const menu = ref.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, []);

  return (
    <details
      ref={ref}
      className={className}
      suppressHydrationWarning
      onKeyDown={(e) => {
        if (e.key === 'Escape' && ref.current?.open) {
          ref.current.open = false;
          ref.current.querySelector('summary')?.focus();
        }
      }}
      onBlur={(e) => {
        // No relatedTarget means focus left the page (another window, the address bar): the menu stays.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary className={summaryClassName} data-variant={summaryVariant} data-size={summaryVariant ? 'md' : undefined}>
        {summary}
      </summary>
      {children}
      {/* The pathname is request data on dynamic routes; under Cache Components it must sit inside Suspense. */}
      <Suspense fallback={null}>
        <CloseOnNavigate
          close={() => {
            if (ref.current) ref.current.open = false;
          }}
        />
      </Suspense>
    </details>
  );
}

/** Closes the menu when the path changes; not on mount, so a menu opened during load stays open. */
function CloseOnNavigate({ close }: { close: () => void }) {
  const pathname = usePathname();
  const onNavigate = useEffectEvent(close);
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    onNavigate();
  }, [pathname]);
  return null;
}
