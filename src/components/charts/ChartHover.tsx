'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { edgeSafeStyle } from './domain';
import styles from './TimeSeriesChart.module.css';

export interface HoverPoint {
  /** Position in % of the plot width. */
  x: number;
  /** Position in % of the plot height; null when the day has no plottable value. */
  y: number | null;
  heading: string;
  rows: Array<{ label: string; value: string }>;
}

/**
 * Crosshair and readout over a server-rendered chart. Pointer snaps to the nearest day; the
 * layer is focusable and arrow keys step through days. Everything shown here is also in the
 * chart's data table.
 */
export function ChartHover({ points, label }: { points: HoverPoint[]; label: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const [spoken, setSpoken] = useState('');
  const layer = useRef<HTMLDivElement>(null);

  const nearest = (clientX: number) => {
    const box = layer.current?.getBoundingClientRect();
    if (!box || points.length === 0) return null;
    const pct = ((clientX - box.left) / box.width) * 100;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].x - pct) < Math.abs(points[best].x - pct)) best = i;
    }
    return best;
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => setIndex(nearest(e.clientX));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const lastIndex = points.length - 1;
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = index == null ? lastIndex : Math.min(lastIndex, index + 1);
    else if (e.key === 'ArrowLeft') next = index == null ? lastIndex : Math.max(0, index - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = lastIndex;
    else if (e.key === 'Escape') {
      setIndex(null);
      return;
    } else return;
    e.preventDefault();
    setIndex(next);
    const p = points[next];
    setSpoken(`${p.heading}: ${p.rows.map((r) => `${r.label} ${r.value}`).join(', ')}`);
  };

  const p = index == null ? null : points[index];

  return (
    <div
      ref={layer}
      className={styles.hoverLayer}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each day.`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setIndex(null)}
      onKeyDown={onKeyDown}
      onBlur={() => setIndex(null)}
    >
      {p ? (
        <>
          <span className={styles.crosshair} style={{ left: `${p.x}%` }} />
          {p.y != null ? <span className={styles.hoverDot} style={{ left: `${p.x}%`, top: `${p.y}%` }} /> : null}
          <span
            className={styles.tooltip}
            data-side={p.x > 60 ? 'left' : 'right'}
            style={edgeSafeStyle(p.x / 100)}
            aria-hidden="true"
          >
            <span className={styles.tooltipHeading}>{p.heading}</span>
            {p.rows.map((r) => (
              <span key={r.label} className={styles.tooltipRow}>
                <span className={styles.tooltipValue}>{r.value}</span>
                <span className={styles.tooltipLabel}>{r.label}</span>
              </span>
            ))}
          </span>
        </>
      ) : null}
      <span className="visually-hidden" aria-live="polite">
        {spoken}
      </span>
    </div>
  );
}
