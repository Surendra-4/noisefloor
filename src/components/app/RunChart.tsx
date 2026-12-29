import { scaleLinear } from 'd3-scale';
import { area, curveStepAfter, line } from 'd3-shape';
import { ChartHover, type HoverPoint } from '@/components/charts/ChartHover';
import { dottedIndices, edgeSafeStyle, isolatedIndices, yDomain, zoneLabelStyle } from '@/components/charts/domain';
import chart from '@/components/charts/TimeSeriesChart.module.css';
import { DataTable } from '@/components/DataTable';
import { formatCount, formatDay, formatInterval, formatPercent, formatPlural } from '@/components/format';
import { InlineDisclosure } from '@/components/InlineDisclosure';
import type { MonitorEvent, RunPoint } from '@/server/monitors/queries';
import { MONITOR_EVENT_BADGES } from './monitor-state';
import { formatStamp } from './time';
import styles from './RunChart.module.css';

const W = 1000;
const H = 400;
const TOP = 52; // headroom for flags
const BOTTOM = 370; // room under the line for failed-run marks

const pctX = (x: number) => `${(x / W) * 100}%`;
const pctY = (y: number) => `${(y / H) * 100}%`;


const STATE_WORDS: Record<NonNullable<RunPoint['state']>, string> = {
  calibrating: 'Calibrating',
  stable: 'Normal',
  watching: 'Watching',
  alarm: 'Alarm',
  insufficient: 'Too few valid samples',
};

const usable = (r: RunPoint) => r.status === 'complete' && r.passRate !== null && r.state !== 'insufficient';

/**
 * A monitor's pass rate run by run: the rate, its 95% interval, the baseline it was compared with,
 * calibrating stretches, flagged events and failed runs. One step per run, evenly spaced, because a
 * run is the unit the detector judges. A data table carries the same numbers.
 */
export function RunChart({ runs, events, height = 260 }: { runs: RunPoint[]; events: MonitorEvent[]; height?: number }) {
  const x = scaleLinear()
    .domain([-0.5, Math.max(runs.length - 0.5, 0.5)])
    .range([0, W]);
  const half = (x(1) - x(0)) / 2;
  const good = runs.filter(usable);
  const y = scaleLinear()
    .domain(yDomain('share', good.flatMap((r) => [r.passRate!, r.ciLow, r.ciHigh, r.baseline].filter((v): v is number => v !== null))))
    .range([BOTTOM, TOP])
    .nice(4);
  const yTicks = y.ticks(4);
  const index = new Map(runs.map((r, i) => [r.id, i]));

  const valuePath = line<RunPoint>()
    .defined(usable)
    .x((_, i) => x(i))
    .y((r) => y(r.passRate ?? 0))(runs);
  const bandPath = area<RunPoint>()
    .defined((r) => usable(r) && r.ciLow !== null && r.ciHigh !== null)
    .x((_, i) => x(i))
    .y0((r) => y(r.ciLow!))
    .y1((r) => y(r.ciHigh!))(runs);
  const compared = (r: RunPoint) => usable(r) && r.baseline !== null;
  const baselinePath = line<RunPoint>()
    .defined(compared)
    .curve(curveStepAfter)
    .x((_, i) => x(i))
    .y((r) => y(r.baseline!))(runs);
  const hasBaseline = good.some((r) => r.baseline !== null);
  // A baseline with no neighbour (the first run after calibration, say) makes a line of no length, so
  // it is drawn across its run's own step.
  const loneBaselines = isolatedIndices(runs.map(compared));

  const calibrating = stretches(runs.map((r) => r.state === 'calibrating'));
  const failed = runs.flatMap((r, i) => (r.status === 'failed' ? [i] : []));
  const flags = events.flatMap((e) => {
    const i = index.get(e.runId);
    return e.kind !== 'run_failed' && i !== undefined ? [{ e, i, kind: e.kind }] : [];
  });
  const latest = good.at(-1);
  // A run with no usable neighbour draws no line or band: give it an interval bar. Dots mark each
  // run of a short series and any isolated run.
  const bandBars = isolatedIndices(runs.map((r) => usable(r) && r.ciLow !== null && r.ciHigh !== null));
  const runPoints = dottedIndices(runs.map(usable)).filter((i) => runs[i] !== latest);
  const xTicks = tickIndices(runs.length);
  const xClose = closeTicks(xTicks, runs.length);

  const hover: HoverPoint[] = runs.map((r, i) => ({
    x: (x(i) / W) * 100,
    y: usable(r) ? (y(r.passRate!) / H) * 100 : null,
    heading: formatDay(r.startedAt, { time: true }),
    rows:
      r.status === 'failed'
        ? [{ label: 'Run', value: 'Failed' }]
        : r.status === 'running'
          ? [{ label: 'Run', value: 'In progress' }]
          : [
              { label: 'Pass rate', value: formatPercent(r.passRate) },
              { label: '95% interval', value: interval(r) },
              { label: 'Baseline', value: r.baseline === null ? 'Calibrating' : formatPercent(r.baseline) },
              { label: 'Valid samples', value: formatCount(r.n) },
            ],
  }));

  return (
    <figure className={chart.figure}>
      <figcaption className={chart.caption}>
        <span className={chart.title}>Pass rate by run</span>
        <span className={chart.description}>
          Share of valid samples that passed every check. Failed API calls are left out, never counted as failures.
        </span>
        {latest ? (
          <span className={chart.readout}>
            Latest {formatPercent(latest.passRate)} on {formatDay(latest.startedAt, { time: true })}
            {latest.baseline !== null ? `, baseline ${formatPercent(latest.baseline)}` : ''}.
            {failed.length > 0 ? ` ${formatPlural(failed.length, 'failed run')} shown along the bottom.` : ''}
          </span>
        ) : null}
      </figcaption>

      <div className={`${chart.plot} ${styles.runPlot}`}>
        <div className={chart.yAxis} aria-hidden="true" style={{ height }}>
          {yTicks.map((t) => (
            <span key={t} className={chart.yTick} style={{ top: pctY(y(t)) }}>
              {Math.round(t * 1000) / 10}%
            </span>
          ))}
        </div>

        <div className={chart.canvas} style={{ height }}>
          <svg className={chart.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            {calibrating.map(([a, b]) => (
              <rect key={`c${a}`} className={chart.calibrating} x={x(a) - half} width={x(b) - x(a) + half * 2} y={0} height={H} />
            ))}
            {yTicks.map((t) => (
              <line key={t} className={chart.grid} x1={0} x2={W} y1={y(t)} y2={y(t)} />
            ))}
            {flags.map(({ e, i }) => (
              <line key={e.id} className={chart.changeDetected} x1={x(i)} x2={x(i)} y1={0} y2={H} />
            ))}
            {bandPath ? <path className={chart.band} d={bandPath} /> : null}
            {hasBaseline && baselinePath ? <path className={chart.baseline} d={baselinePath} /> : null}
            {loneBaselines.map((i) => (
              <line
                key={`l${i}`}
                className={chart.baseline}
                x1={x(i) - half}
                x2={x(i) + half}
                y1={y(runs[i].baseline!)}
                y2={y(runs[i].baseline!)}
              />
            ))}
            {valuePath ? <path className={chart.value} d={valuePath} /> : null}
          </svg>

          {calibrating.map(([a, b]) => (
            <span key={`cl${a}`} className={chart.zoneLabel} style={zoneLabelStyle((x(a) - half) / W, (x(b) + half) / W)} aria-hidden="true">
              Calibrating
            </span>
          ))}
          {flags.map(({ e, i, kind }) => (
            <span
              key={`f${e.id}`}
              className={chart.flag}
              data-side={x(i) / W > 0.6 ? 'left' : 'right'}
              style={{ left: pctX(x(i)) }}
              aria-hidden="true"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" className={chart.flagMark}>
                <path d={kind === 'anomaly' ? 'M5 0l5 5-5 5-5-5z' : 'M5 0.5l5 9H0z'} />
              </svg>
              <span className={chart.flagText}>{MONITOR_EVENT_BADGES[kind].word}</span>
            </span>
          ))}
          {bandBars.map((i) => (
            <span
              key={`b${i}`}
              className={chart.bandBar}
              style={{ left: pctX(x(i)), top: pctY(y(runs[i].ciHigh!)), bottom: `${(1 - y(runs[i].ciLow!) / H) * 100}%` }}
              aria-hidden="true"
            />
          ))}
          {runPoints.map((i) => (
            <span
              key={`p${i}`}
              className={chart.point}
              style={{ left: pctX(x(i)), top: pctY(y(runs[i].passRate!)) }}
              aria-hidden="true"
            />
          ))}
          {failed.map((i) => (
            <svg
              key={`x${i}`}
              className={styles.failed}
              style={{ left: pctX(x(i)) }}
              width="10"
              height="10"
              viewBox="0 0 10 10"
              aria-hidden="true"
            >
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
            </svg>
          ))}
          {latest ? (
            <span
              className={chart.endDot}
              style={{ left: pctX(x(runs.indexOf(latest))), top: pctY(y(latest.passRate!)) }}
              aria-hidden="true"
            />
          ) : null}
          <ChartHover points={hover} label="Pass rate by run" />
        </div>

        <div className={`${chart.xAxis} ${styles.runAxis}`} aria-hidden="true">
          {xTicks.map((i) => {
            // In two parts, so a narrow plot can set the time under the day.
            const [day, time] = formatStamp(runs[i].startedAt).replace(' UTC', '').split(', ');
            return (
              <span key={i} className={chart.xTick} style={edgeSafeStyle(x(i) / W)} data-close={xClose.has(i) || undefined}>
                {day}
                <span className={styles.stampComma}>,</span> <span className={styles.stampTime}>{time}</span>
              </span>
            );
          })}
        </div>
      </div>

      <ul className={chart.legend} aria-label="Key">
        <li>
          <span className={chart.keyLine} /> Pass rate per run
        </li>
        {bandPath || bandBars.length > 0 ? (
          <li>
            <span className={chart.keyBand} /> 95% interval
          </li>
        ) : null}
        {hasBaseline ? (
          <li>
            <span className={chart.keyBaseline} /> Baseline (normal level)
          </li>
        ) : null}
        {calibrating.length > 0 ? (
          <li>
            <span className={chart.keyCalibrating} /> Calibrating: no flags possible yet
          </li>
        ) : null}
        {flags.length > 0 ? (
          <li>
            <span className={styles.keyFlag} /> Flagged run
          </li>
        ) : null}
        {failed.length > 0 ? (
          <li>
            <svg className={styles.keyFailed} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
            </svg>
            Failed run (no reading)
          </li>
        ) : null}
      </ul>

      <InlineDisclosure label={`Data table (${formatPlural(runs.length, 'run')})`}>
        <DataTable caption="Pass rate by run" hideCaption density="dense" className={chart.tableFrame}>
          <thead>
            <tr>
              <th scope="col">Started</th>
              <th scope="col" data-num>
                Pass rate
              </th>
              <th scope="col" data-num>
                95% interval
              </th>
              <th scope="col" data-num>
                Baseline
              </th>
              <th scope="col" data-num>
                Valid samples
              </th>
              <th scope="col">State</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <th scope="row" className={styles.stamp}>
                  {formatDay(r.startedAt, { time: true })}
                </th>
                <td data-num>{formatPercent(r.passRate)}</td>
                <td data-num>{interval(r)}</td>
                <td data-num>{formatPercent(r.baseline)}</td>
                <td data-num>{formatCount(r.n)}</td>
                <td>
                  {r.status === 'failed' ? 'Failed' : r.status === 'running' ? 'In progress' : r.state ? STATE_WORDS[r.state] : ''}
                  {r.anomaly ? ', one-run anomaly' : ''}
                  {r.trigger === 'manual' ? ' (run by hand)' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </InlineDisclosure>
    </figure>
  );
}

/** "35.4–87.9%"; an en dash when the run has no interval. */
const interval = (r: RunPoint) => formatInterval('share', r.ciLow, r.ciHigh);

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

/** Up to five evenly spaced run indices, always including the first and last. */
function tickIndices(n: number): number[] {
  if (n <= 5) return Array.from({ length: n }, (_, i) => i);
  return [...new Set(Array.from({ length: 5 }, (_, k) => Math.round((k * (n - 1)) / 4)))];
}

/**
 * Of the labelled runs between the first and last, those less than a sixth of the plot from a neighbour
 * that stays (with seven or eight runs, five labels put some a single run apart). That is less than a date
 * and time is wide on a tablet, so a narrower plot leaves them out.
 */
function closeTicks(ticks: number[], n: number): Set<number> {
  const close = new Set<number>();
  let kept = ticks[0];
  for (const i of ticks.slice(1, -1)) {
    if (i - kept < n / 6 || ticks[ticks.length - 1] - i < n / 6) close.add(i);
    else kept = i;
  }
  return close;
}
