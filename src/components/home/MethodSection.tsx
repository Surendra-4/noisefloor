import Link from 'next/link';
import { METRICS, type MetricKey } from '@/config/metrics';
import type { MetricPoint, SiteSummary } from '@/db/read-models';
import { TimeSeriesChart, type ChartChange } from '../charts/TimeSeriesChart';
import { formatCount, formatTimes } from '../format';
import styles from './MethodSection.module.css';

export interface MethodExample {
  modelName: string;
  simulated: boolean;
  metric: MetricKey;
  points: MetricPoint[];
  changes: ChartChange[];
}

export interface MethodSectionProps {
  suite: SiteSummary['suite'];
  /** Expected false sustained-change alarms per year across every tracked model (from detectConfig). */
  falseAlarmsPerYear: number;
  /** A real series to show the noise band and a flag on; null before any data exists. */
  example: MethodExample | null;
}

/** "How it works": the method in three plain steps, and one chart that shows it working. */
export function MethodSection({ suite, falseAlarmsPerYear, example }: MethodSectionProps) {
  const items = suite.items > 0 ? formatCount(suite.items) : 'the same';
  // A band needs two days with an interval; a single day would be one dot, which explains nothing.
  const chart = example && example.points.filter((p) => p.ciLow !== null && p.ciHigh !== null).length >= 2 ? example : null;

  return (
    <section className="page section" data-scale="display" aria-labelledby="method-title">
      <div className="section-head">
        <h2 id="method-title" className="section-title">
          How it works
        </h2>
        {/* The two links stay together at the right of the heading line (under it on phones). */}
        <div className="section-head">
          <Link href="/methodology" className="link-standalone">
            Read the full method
          </Link>
          <Link href="/guides/did-chatgpt-get-dumber" className="link-standalone">
            Did a model really get worse? How to tell
          </Link>
        </div>
      </div>

      <div className={styles.steps}>
        <div className={styles.step}>
          <h3 className="section-subtitle">Send the same questions every day</h3>
          <p>
            Every day, every tracked model gets {items} questions through its public API, each sent{' '}
            {formatTimes(suite.repsPerItem)}. Answers are graded by fixed rules, never by another model. A failed API call is logged as an error,
            not as a failed test.
          </p>
        </div>
        <div className={styles.step}>
          <h3 className="section-subtitle">Measure the normal wobble</h3>
          <p>
            A model gives different answers on every run, so its score moves a little each day. The first days set its
            baseline and how far it usually strays.{chart ? ' The grey band on the chart below is that range for each day.' : null}
          </p>
        </div>
        <div className={styles.step}>
          <h3 className="section-subtitle">Flag only what the wobble cannot explain</h3>
          <p>
            A change is flagged when results stay away from the baseline for longer than chance allows. The threshold
            is set so all tracked models together expect about{' '}
            {falseAlarmsPerYear === 1 ? 'one false alarm' : `${falseAlarmsPerYear} false alarms`} a year. Every flag
            shows its sample size, size of change and interval.
          </p>
        </div>
      </div>

      {chart ? (
        <div className={styles.chart}>
          <TimeSeriesChart
            metric={chart.metric}
            points={chart.points}
            changes={chart.changes}
            simulated={chart.simulated}
            title={`${chart.modelName}: ${METRICS[chart.metric].label.toLowerCase()} by day`}
            description={
              chart.changes.length > 0
                ? 'Each day’s score wobbles inside its band. The red span runs from when the change began to the day the detector was sure enough to flag it.'
                : 'Each day’s score wobbles inside its band. Nothing on this model has moved far enough, for long enough, to be flagged.'
            }
          />
        </div>
      ) : null}
    </section>
  );
}
