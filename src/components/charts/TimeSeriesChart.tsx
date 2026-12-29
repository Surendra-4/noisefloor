import type { ReactNode } from 'react';
import { scaleLinear, scaleUtc } from 'd3-scale';
import { area, curveStepAfter, line } from 'd3-shape';
import { METRICS, type MetricKey } from '@/config/metrics';
import { detectConfig } from '@/config/monitoring';
import type { ChangeKind, MetricPoint } from '@/db/read-models';
import { DataTable } from '../DataTable';
import { EmptyState } from '../EmptyState';
import { formatCount, formatDay, formatInterval, formatMetric, formatPlural } from '../format';
import { InlineDisclosure } from '../InlineDisclosure';
import { CHANGE_BADGES } from '../StateBadge';
import { flagSide } from './flags';
import { SimulatedTag } from '../SimulatedTag';
import { ChartHover, type HoverPoint } from './ChartHover';
import { AXIS_BANDS, dottedIndices, edgeSafeStyle, isolatedIndices, labelsThatFit, yDomain, zoneLabelStyle } from './domain';
import styles from './TimeSeriesChart.module.css';

/** A change event to mark on the chart. `ChangeSummary` satisfies this. */
export interface ChartChange {
  id: string;
  kind: ChangeKind;
  onsetDay: string;
  detectedDay: string;
}

export interface TimeSeriesChartProps {
  metric: MetricKey;
  /** Daily points, oldest first. */
  points: MetricPoint[];
  /** Visible figure title, e.g. "Quality, last 90 days". */
  title: ReactNode;
  /** Replaces the metric's standard description under the title. */
  description?: ReactNode;
  /** Change events in this window, marked from onset to detection. */
  changes?: ChartChange[];
  /** Days a new test-suite version began. */
  harnessChanges?: string[];
  /** Labels the figure as simulated data. */
  simulated?: boolean;
  /** Plot height in px (axis band excluded). */
  height?: number;
}

const W = 1000;
const H = 400;
const TOP = 52; // headroom for event flags
const BOTTOM = 392;
const DAY_MS = 86_400_000;

const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const pctX = (x: number) => `${(x / W) * 100}%`;
const pctY = (y: number) => `${(y / H) * 100}%`;

/**
 * A metric's daily series on a white panel: value line, 95% interval band, baseline reference,
 * one-day anomalies, change events (onset → detected), calibrating and insufficient days.
 * Server-rendered SVG with an optional client hover layer; a data table carries the same values.
 */
export function TimeSeriesChart({
  metric,
  points,
  title,
  description,
  changes = [],
  harnessChanges = [],
  simulated = false,
  height = 260,
}: TimeSeriesChartProps) {
  const info = METRICS[metric];
  const fmt = (v: number | null) => formatMetric(metric, v);
  // The detector tests only some metrics. The others have no baseline and no state: they are shown as measured.
  const judged = (detectConfig.alarmedMetrics as readonly string[]).includes(metric);
  const about = (
    <>
      {description ?? info.description}
      {judged ? null : ' This figure is for reference and is not checked for change.'}
    </>
  );

  if (points.length === 0) {
    return (
      <figure className={styles.figure}>
        <figcaption className={styles.caption}>
          <span className={styles.titleRow}>
            <span className={styles.title}>{title}</span>
            {simulated ? <SimulatedTag /> : null}
          </span>
          <span className={styles.description}>{about}</span>
        </figcaption>
        {/* In the place the plot would occupy, as tall as it, so a pair of charts stays aligned. */}
        <div className={styles.emptyPlot} style={{ minHeight: height }}>
          <EmptyState title="No readings yet">A point is added for each day this is measured.</EmptyState>
        </div>
      </figure>
    );
  }

  const first = toMs(points[0].day);
  const last = toMs(points[points.length - 1].day);
  const x = scaleUtc()
    .domain([new Date(first - DAY_MS / 2), new Date(last + DAY_MS / 2)])
    .range([0, W]);
  const xDay = (day: string) => x(new Date(toMs(day)));
  const halfDay = (x(new Date(first + DAY_MS)) - x(new Date(first))) / 2;

  const domainValues = points.flatMap((p) =>
    [p.value, p.ciLow, p.ciHigh, p.baseline].filter((v): v is number => v != null),
  );
  const y = scaleLinear().domain(yDomain(info.unit, domainValues)).range([BOTTOM, TOP]).nice(4);
  const yTicks = y.ticks(4);
  // With a week or less of data, label each day; otherwise let the scale choose.
  const xTicks = points.length <= 7 ? points.map((p) => new Date(toMs(p.day))) : x.ticks(6);
  const xLabels = xTicks.map((t) => ({ at: x(t) / W, text: formatDay(t.toISOString().slice(0, 10), { year: false }) }));
  // A narrow axis has no room for all of them: which labels each of its widths can hold.
  const atWidths = Object.entries(AXIS_BANDS).map(([band, width]) => ({ band, shown: labelsThatFit(xLabels, width) }));

  // A day with too few valid samples to test is left off the line, where there is a test.
  const usable = (p: MetricPoint) => !judged || p.state !== 'insufficient';
  const valuePath = line<MetricPoint>()
    .defined(usable)
    .x((p) => xDay(p.day))
    .y((p) => y(p.value))(points);
  const bandPath = area<MetricPoint>()
    .defined((p) => usable(p) && p.ciLow != null && p.ciHigh != null)
    .x((p) => xDay(p.day))
    .y0((p) => y(p.ciLow!))
    .y1((p) => y(p.ciHigh!))(points);
  const hasBaseline = points.some((p) => p.baseline != null);
  const baselinePath = line<MetricPoint>()
    .defined((p) => p.baseline != null)
    .curve(curveStepAfter)
    .x((p) => xDay(p.day))
    .y((p) => y(p.baseline!))(points);

  const calibrating = runs(points, (p) => p.state === 'calibrating');
  const insufficient = points.filter((p) => !usable(p));
  const anomalies = points.filter((p) => p.anomaly && usable(p));
  const inWindow = (day: string) => toMs(day) >= first && toMs(day) <= last;
  const events = changes.filter((c) => inWindow(c.detectedDay) || inWindow(c.onsetDay));
  const suiteDays = harnessChanges.filter(inWindow);
  const latest = [...points].reverse().find(usable) ?? points[points.length - 1];
  // A point with no usable neighbour draws no line or band: give it an interval bar. Dots mark
  // each day of a short series and any isolated day.
  const hasBand = (p: MetricPoint) => usable(p) && p.ciLow != null && p.ciHigh != null;
  const bandBars = isolatedIndices(points.map(hasBand)).map((i) => points[i]);
  const dayPoints = dottedIndices(points.map(usable))
    .map((i) => points[i])
    .filter((p) => p !== latest);
  const latestBaseline = [...points].reverse().find((p) => p.baseline != null)?.baseline ?? null;

  const hover: HoverPoint[] = points.map((p) => ({
    x: (xDay(p.day) / W) * 100,
    y: usable(p) ? (y(p.value) / H) * 100 : null,
    heading: formatDay(p.day),
    rows: [
      { label: info.label, value: usable(p) ? fmt(p.value) : 'Too few samples' },
      { label: '95% interval', value: formatInterval(metric, p.ciLow, p.ciHigh) },
      ...(judged ? [{ label: 'Baseline', value: p.baseline == null ? 'Calibrating' : fmt(p.baseline) }] : []),
      { label: 'Samples', value: formatCount(p.n) },
      ...(p.anomaly ? [{ label: 'Flag', value: 'One-day anomaly' }] : []),
    ],
  }));

  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        <span className={styles.titleRow}>
          <span className={styles.title}>{title}</span>
          {simulated ? <SimulatedTag /> : null}
        </span>
        <span className={styles.description}>{about}</span>
        <span className={styles.readout}>
          Latest {fmt(latest.value)} on {formatDay(latest.day)}
          {latestBaseline != null ? `, baseline ${fmt(latestBaseline)}` : ''}.
          {events.length > 0 ? ` ${formatPlural(events.length, 'flagged change')} in this window.` : ''}
        </span>
      </figcaption>

      <div className={styles.plot}>
        <div className={styles.yAxis} aria-hidden="true" style={{ height }}>
          {yTicks.map((t) => (
            <span key={t} className={styles.yTick} style={{ top: pctY(y(t)) }}>
              {formatTick(info.unit, t)}
            </span>
          ))}
        </div>

        <div className={styles.canvas} style={{ height }}>
          <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            {calibrating.map((r) => (
              <rect
                key={`cal-${r[0].day}`}
                className={styles.calibrating}
                x={xDay(r[0].day) - halfDay}
                width={xDay(r[r.length - 1].day) - xDay(r[0].day) + halfDay * 2}
                y={0}
                height={H}
              />
            ))}
            {yTicks.map((t) => (
              <line key={t} className={styles.grid} x1={0} x2={W} y1={y(t)} y2={y(t)} />
            ))}
            {events.map((c) => {
              const x0 = xDay(c.onsetDay);
              const x1 = Math.max(xDay(c.detectedDay), x0 + 2);
              return (
                <g key={c.id}>
                  <rect className={styles.changeSpan} x={x0} width={x1 - x0} y={0} height={H} />
                  <line className={styles.changeOnset} x1={x0} x2={x0} y1={0} y2={H} />
                  <line className={styles.changeDetected} x1={x1} x2={x1} y1={0} y2={H} />
                </g>
              );
            })}
            {suiteDays.map((d) => (
              <line key={d} className={styles.suite} x1={xDay(d)} x2={xDay(d)} y1={0} y2={H} />
            ))}
            {bandPath ? <path className={styles.band} d={bandPath} /> : null}
            {hasBaseline && baselinePath ? <path className={styles.baseline} d={baselinePath} /> : null}
            {valuePath ? <path className={styles.value} d={valuePath} /> : null}
          </svg>

          {calibrating.map((r) => {
            const from = (xDay(r[0].day) - halfDay) / W;
            return (
              <span
                key={`cal-l-${r[0].day}`}
                className={styles.zoneLabel}
                data-late={from > 0.15 || undefined}
                style={zoneLabelStyle(from, (xDay(r[r.length - 1].day) + halfDay) / W)}
                aria-hidden="true"
              >
                Calibrating
              </span>
            );
          })}

          {events.map((c) => {
            const xd = xDay(c.detectedDay);
            const side = flagSide(xd / W, events.map((e) => xDay(e.detectedDay) / W));
            return (
              <span
                key={`f-${c.id}`}
                className={styles.flag}
                data-side={side}
                style={{ left: pctX(xd) }}
                aria-hidden="true"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" className={styles.flagMark}>
                  <path d={c.kind === 'anomaly' ? 'M5 0l5 5-5 5-5-5z' : 'M5 0.5l5 9H0z'} />
                </svg>
                <span className={styles.flagText}>
                  {CHANGE_BADGES[c.kind].word} detected {formatDay(c.detectedDay, { year: false })}
                </span>
              </span>
            );
          })}

          {suiteDays.map((d) => (
            <span
              key={`s-${d}`}
              className={styles.suiteLabel}
              data-side={xDay(d) / W > 0.6 ? 'left' : 'right'}
              style={{ left: pctX(xDay(d)) }}
              aria-hidden="true"
            >
              Suite updated
            </span>
          ))}

          {bandBars.map((p) => (
            <span
              key={`b-${p.day}`}
              className={styles.bandBar}
              style={{ left: pctX(xDay(p.day)), top: pctY(y(p.ciHigh!)), bottom: `${(1 - y(p.ciLow!) / H) * 100}%` }}
              aria-hidden="true"
            />
          ))}
          {dayPoints.map((p) => (
            <span
              key={`p-${p.day}`}
              className={styles.point}
              style={{ left: pctX(xDay(p.day)), top: pctY(y(p.value)) }}
              aria-hidden="true"
            />
          ))}
          {anomalies.map((p) => (
            <span
              key={`a-${p.day}`}
              className={styles.anomaly}
              style={{ left: pctX(xDay(p.day)), top: pctY(y(p.value)) }}
              aria-hidden="true"
            />
          ))}
          {insufficient.map((p) => (
            <span
              key={`i-${p.day}`}
              className={styles.insufficient}
              style={{ left: pctX(xDay(p.day)), top: pctY(y(p.value)) }}
              aria-hidden="true"
            />
          ))}
          {usable(latest) ? (
            <span
              className={styles.endDot}
              style={{ left: pctX(xDay(latest.day)), top: pctY(y(latest.value)) }}
              aria-hidden="true"
            />
          ) : null}

          <ChartHover points={hover} label={`${info.label} by day`} />
        </div>

        <div className={styles.xAxis} aria-hidden="true">
          {xLabels.map((label, i) => (
            <span
              key={xTicks[i].toISOString()}
              className={styles.xTick}
              data-hide={atWidths.filter((w) => !w.shown[i]).map((w) => w.band).join(' ') || undefined}
              style={edgeSafeStyle(label.at)}
            >
              {label.text}
            </span>
          ))}
        </div>
      </div>

      <ul className={styles.legend} aria-label="Key">
        <li>
          <span className={styles.keyLine} /> Daily value
        </li>
        {bandPath || bandBars.length > 0 ? (
          <li>
            <span className={styles.keyBand} /> 95% interval
          </li>
        ) : null}
        {hasBaseline ? (
          <li>
            <span className={styles.keyBaseline} /> Baseline (normal level)
          </li>
        ) : null}
        {calibrating.length > 0 ? (
          <li>
            <span className={styles.keyCalibrating} /> Calibrating: no flags possible yet
          </li>
        ) : null}
        {anomalies.length > 0 ? (
          <li>
            <span className={styles.keyAnomaly} /> One-day anomaly
          </li>
        ) : null}
        {insufficient.length > 0 ? (
          <li>
            <span className={styles.keyInsufficient} /> Too few valid samples
          </li>
        ) : null}
        {events.length > 0 ? (
          <li>
            <span className={styles.keyChange} /> Change, from onset to detection
          </li>
        ) : null}
      </ul>

      <InlineDisclosure label={`Data table (${formatPlural(points.length, 'day')})`}>
        {/* A long series scrolls inside the frame under a sticky head rather than running down the page. */}
        <DataTable caption={`${info.label} by day`} hideCaption density="dense" className={styles.tableFrame}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" data-num>
                {info.label}
              </th>
              <th scope="col" data-num>
                95% interval
              </th>
              {judged ? (
                <th scope="col" data-num>
                  Baseline
                </th>
              ) : null}
              <th scope="col" data-num>
                Samples
              </th>
              {judged ? <th scope="col">State</th> : null}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.day}>
                <th scope="row" className={styles.tableDay}>
                  {formatDay(p.day)}
                </th>
                <td data-num>{fmt(p.value)}</td>
                <td data-num>{formatInterval(metric, p.ciLow, p.ciHigh)}</td>
                {judged ? <td data-num>{fmt(p.baseline)}</td> : null}
                <td data-num>{formatCount(p.n)}</td>
                {judged ? (
                  <td className={styles.tableState}>
                    {STATE_WORDS[p.state]}
                    {p.anomaly ? ', one-day anomaly' : ''}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </DataTable>
      </InlineDisclosure>
    </figure>
  );
}

const STATE_WORDS: Record<MetricPoint['state'], string> = {
  calibrating: 'Calibrating',
  stable: 'Normal',
  watching: 'Watching',
  alarm: 'Alarm',
  insufficient: 'Too few samples',
};

function formatTick(unit: (typeof METRICS)[MetricKey]['unit'], v: number): string {
  switch (unit) {
    case 'share':
      return `${Math.round(v * 1000) / 10}%`;
    case 'ms':
      return v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`;
    case 'usd_per_1k':
      // Two decimals on every tick, so one axis never mixes "$0.80" with "$1.0".
      return `$${v.toFixed(2)}`;
    default:
      return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`;
  }
}

/** Consecutive runs of points matching `test`. */
function runs<T>(items: T[], test: (item: T) => boolean): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  for (const item of items) {
    if (test(item)) cur.push(item);
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}
