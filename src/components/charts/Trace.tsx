import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { yDomain } from './domain';
import styles from './Trace.module.css';

export interface TraceProps {
  /** Shares (0..1), oldest first, one point per run or day. */
  points: Array<{ day: string; value: number; anomaly: boolean }>;
  /** Accessible description; omit when the surrounding text already states the numbers (then it is aria-hidden). */
  title?: string;
  width?: number;
  height?: number;
}

/** The 30-day row trace: no axes, last value emphasised, one-day anomalies marked with a diamond. */
export function Trace({ points, title, width = 128, height = 34 }: TraceProps) {
  const pad = 5;
  if (points.length === 0) {
    return (
      <svg className={styles.trace} width={width} height={height} aria-hidden="true">
        <line x1={pad} x2={width - pad} y1={height / 2} y2={height / 2} className={styles.empty} />
      </svg>
    );
  }

  // A single day sits at the right end, where the latest point always is.
  const x = scaleLinear()
    .domain(points.length === 1 ? [-1, 0] : [0, points.length - 1])
    .range([pad, width - pad - 2]);
  const y = scaleLinear().domain(yDomain('share', points.map((p) => p.value))).range([height - pad, pad]);
  const d = line<(typeof points)[number]>()
    .x((_, i) => x(i))
    .y((p) => y(p.value))(points);
  const last = points[points.length - 1];
  const lastX = x(points.length - 1);

  return (
    <svg
      className={styles.trace}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d={d ?? undefined} className={styles.line} />
      {points.map((p, i) =>
        p.anomaly ? (
          <path
            key={p.day}
            className={styles.anomaly}
            d={`M${x(i)} ${y(p.value) - 4.5}l4.5 4.5-4.5 4.5-4.5-4.5z`}
          />
        ) : null,
      )}
      <circle cx={lastX} cy={y(last.value)} r={3} className={styles.last} />
    </svg>
  );
}
