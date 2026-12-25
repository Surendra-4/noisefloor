import type { ReactNode } from 'react';
import styles from './Badge.module.css';

/** neutral: plain facts (Paused, Not confirmed). ok, watch, changed, notice: the state colours. */
export type BadgeTone = 'neutral' | 'ok' | 'watch' | 'changed' | 'notice';

/** The shapes a badge, callout or legend can lead with. Each state has its own, so colour never travels alone. */
export type StateShape = 'circle' | 'diamond' | 'triangle' | 'half' | 'square' | 'spike' | 'hexagon' | 'dot';

/** The shape each tone draws when the caller passes neither `shape` nor `icon`. */
const TONE_SHAPE: Record<BadgeTone | 'idle', StateShape> = {
  neutral: 'dot',
  ok: 'circle',
  watch: 'diamond',
  changed: 'triangle',
  notice: 'half',
  idle: 'square',
};

export interface BadgeProps {
  /** Colour family. `idle` (no data) is what StateBadge uses for "No data"; prefer `neutral` elsewhere. */
  tone?: BadgeTone | 'idle';
  /** sm in tables and lists (no fill); md in page headers and panels (a tinted pill). */
  size?: 'sm' | 'md';
  /** The shape before the word. Defaults to the tone's shape, so a badge never relies on colour alone. */
  shape?: StateShape;
  /** A 12px icon before the word, used instead of a shape. Ignored when `shape` is set. */
  icon?: ReactNode;
  /** One plain sentence shown on hover. */
  title?: string;
  children: ReactNode;
}

/**
 * The one badge: a shape (or icon) plus a word. StateBadge is built on it; use it directly for any other
 * short status word ("Paused", "Not confirmed", "Done") instead of a hand-made pill.
 *
 *   <Badge tone="neutral" size="sm">Paused</Badge>
 *   <Badge tone="ok" shape="circle" size="md">Verified</Badge>
 */
export function Badge({ tone = 'neutral', size = 'sm', shape, icon, title, children }: BadgeProps) {
  return (
    <span
      className={styles.badge}
      data-tone={tone}
      data-size={size}
      title={title}
    >
      {icon && !shape ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : (
        <StateShape shape={shape ?? TONE_SHAPE[tone]} />
      )}
      <span>{children}</span>
    </span>
  );
}

/** A state shape on its own, for badges, callouts, legends and chart keys. Coloured by currentColor. */
export function StateShape({ shape, size = 12 }: { shape: StateShape; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 12 12', 'aria-hidden': true, className: styles.shape };
  switch (shape) {
    case 'circle':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="5" fill="currentColor" />
        </svg>
      );
    case 'dot':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="3" fill="currentColor" />
        </svg>
      );
    case 'diamond':
      return (
        <svg {...common}>
          <path d="M6 0.6L11.4 6 6 11.4 0.6 6z" fill="currentColor" />
        </svg>
      );
    case 'triangle':
      return (
        <svg {...common}>
          <path d="M6 0.8L11.6 11H0.4z" fill="currentColor" />
        </svg>
      );
    case 'half':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" />
        </svg>
      );
    case 'square':
      return (
        <svg {...common}>
          <rect
            x="1.3"
            y="1.3"
            width="9.4"
            height="9.4"
            rx="1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray="2.4 1.6"
          />
        </svg>
      );
    case 'spike':
      return (
        <svg {...common}>
          <path d="M0.5 9.5h3L6 0.8 8.5 9.5h3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg {...common}>
          <path d="M3.2 0.9h5.6L11.6 6 8.8 11.1H3.2L0.4 6z" fill="currentColor" />
        </svg>
      );
  }
}
