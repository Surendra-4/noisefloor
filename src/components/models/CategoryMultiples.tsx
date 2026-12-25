import { scaleLinear } from 'd3-scale';
import { area, curveStepAfter, line } from 'd3-shape';
import type { MetricPoint } from '@/db/read-models';
import { CATEGORIES, type Category } from '@/core/suite/categories';
import { dottedIndices, isolatedIndices, yDomain } from '../charts/domain';
import { EmptyState } from '../EmptyState';
import { formatInterval, formatPercent } from '../format';
import styles from './CategoryMultiples.module.css';

const W = 240;
const H = 72;

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/**
 * Daily quality per test category as small multiples on one shared scale, so a category's level and
 * wobble compare directly. The latest value, interval and baseline are printed beside each plot.
 */
export function CategoryMultiples({ categories }: { categories: Array<{ category: string; series: MetricPoint[] }> }) {
  const withData = categories.filter((c) => c.series.length > 0);
  if (withData.length === 0) {
    return <EmptyState title="No category readings yet">Each category&rsquo;s plot appears with its first daily reading.</EmptyState>;
  }

  const all = withData.flatMap((c) => c.series.flatMap((p) => [p.value, p.ciLow, p.ciHigh].filter((v): v is number => v != null)));
  const y = scaleLinear().domain(yDomain('share', all)).range([H, 0]);
  const [lo, hi] = y.domain();

  return (
    <div className={styles.block}>
      <p className={styles.scale}>
        All plots share one scale, {formatPercent(lo, 0)} to {formatPercent(hi, 0)}.
      </p>
      <ul className={styles.grid}>
        {withData.map(({ category, series }) => {
          const info = CATEGORIES[category as Category];
          const n = series.length;
          // One day sits in the middle; more days spread edge to edge.
          const x = n === 1 ? () => W / 2 : scaleLinear().domain([0, n - 1]).range([0, W]);
          const step = n === 1 ? W : W / (n - 1);
          const usable = (p: MetricPoint) => p.state !== 'insufficient';
          const hasBand = (p: MetricPoint) => usable(p) && p.ciLow != null && p.ciHigh != null;
          const valueD = line<MetricPoint>().defined(usable).x((_, i) => x(i)).y((p) => y(p.value))(series);
          const bandD = area<MetricPoint>()
            .defined(hasBand)
            .x((_, i) => x(i))
            .y0((p) => y(p.ciLow!))
            .y1((p) => y(p.ciHigh!))(series);
          const baseD = line<MetricPoint>()
            .defined((p) => p.baseline != null)
            .curve(curveStepAfter)
            .x((_, i) => x(i))
            .y((p) => y(p.baseline!))(series);
          const calibrating = stretches(series.map((p) => p.state === 'calibrating'));
          const bandBars = isolatedIndices(series.map(hasBand));
          const latestIndex = series.findLastIndex(usable);
          const dayPoints = dottedIndices(series.map(usable)).filter((i) => i !== latestIndex);
          const latest = series.at(-1)!;
          return (
            <li key={category} className={styles.cell}>
              <div className={styles.head}>
                <h3 className="section-subtitle">{info?.label ?? category}</h3>
                <span className={styles.latest}>
                  <span className="visually-hidden">Latest </span>
                  {formatPercent(latest.value)}
                </span>
              </div>
              {info?.description ? <p className={styles.description}>{info.description}</p> : null}
              <div className={styles.plot} aria-hidden="true">
                <span className={styles.tick} style={{ top: 0 }}>
                  {formatPercent(hi, 0)}
                </span>
                <span className={styles.tick} style={{ top: '100%' }}>
                  {formatPercent(lo, 0)}
                </span>
                <div className={styles.canvas}>
                  <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
                    {calibrating.map(([a, b]) => {
                      const x0 = Math.max(0, x(a) - step / 2);
                      const x1 = Math.min(W, x(b) + step / 2);
                      return <rect key={a} className={styles.calibrating} x={x0} width={x1 - x0} y={0} height={H} />;
                    })}
                    <line className={styles.gridline} x1={0} x2={W} y1={0} y2={0} />
                    {bandD ? <path className={styles.band} d={bandD} /> : null}
                    {baseD ? <path className={styles.baseline} d={baseD} /> : null}
                    {valueD ? <path className={styles.value} d={valueD} /> : null}
                  </svg>
                  {bandBars.map((i) => (
                    <span
                      key={`b${i}`}
                      className={styles.bandBar}
                      style={{ left: pct(x(i), W), top: pct(y(series[i].ciHigh!), H), bottom: pct(H - y(series[i].ciLow!), H) }}
                    />
                  ))}
                  {dayPoints.map((i) => (
                    <span key={`p${i}`} className={styles.dot} style={{ left: pct(x(i), W), top: pct(y(series[i].value), H) }} />
                  ))}
                  {series.map((p, i) =>
                    p.anomaly && usable(p) ? (
                      <span key={`a${i}`} className={styles.anomaly} style={{ left: pct(x(i), W), top: pct(y(p.value), H) }} />
                    ) : !usable(p) ? (
                      <span key={`i${i}`} className={styles.insufficient} style={{ left: pct(x(i), W), top: pct(y(p.value), H) }} />
                    ) : null,
                  )}
                  {latestIndex >= 0 ? (
                    <span
                      className={styles.dot}
                      style={{ left: pct(x(latestIndex), W), top: pct(y(series[latestIndex].value), H) }}
                    />
                  ) : null}
                </div>
              </div>
              <p className={styles.sub}>
                95% interval {formatInterval('quality', latest.ciLow, latest.ciHigh)}
                {latest.baseline != null ? `, baseline ${formatPercent(latest.baseline)}` : ''}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** [first, last] index pairs of consecutive `true`s. */
function stretches(flags: boolean[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  flags.forEach((on, i) => {
    if (!on) return;
    const last = out.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else out.push([i, i]);
  });
  return out;
}
