import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { LinkButton } from '@/components/Button';
import { CalibrationProgress } from '@/components/CalibrationProgress';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { HeaderCounter } from '@/components/HeaderCounter';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelBody, PanelFoot } from '@/components/Panel';
import { Callout } from '@/components/Callout';
import { SimulatedTag } from '@/components/SimulatedTag';
import { Stat, StatGroup } from '@/components/Stat';
import { StateBadge } from '@/components/StateBadge';
import { formatCount, formatDay, formatInterval, formatPercent, formatPlural } from '@/components/format';
import { Confirm } from '@/components/app/Confirm';
import { RunChart } from '@/components/app/RunChart';
import { When } from '@/components/app/When';
import { SCHEDULE_LABELS, SENSITIVITY_LABELS, falseAlarmRate } from '@/components/app/monitor-labels';
import {
  MONITOR_STATE_MEANINGS,
  calibrationRuns,
  headline,
  latestReading,
  monitorStatus,
  runsSinceChange,
} from '@/components/app/monitor-state';
import { requestTime } from '@/components/app/time';
import { monitorDetectConfig, monitorSensitivity } from '@/config/monitoring';
import { getDb } from '@/db/client';
import { requireUser } from '@/server/auth/current-user';
import type { RunFailedDetail } from '@/server/monitors/alerts';
import { deleteMonitor, resetBaseline } from '@/server/monitors/actions';
import { getMonitor } from '@/server/monitors/queries';
import { EventHistory } from './EventHistory';
import { PauseResume } from './PauseResume';
import { PromptResults } from './PromptResults';
import { RunNow } from './RunNow';
import layout from '../../_lib/detail-page.module.css';
import styles from './monitor.module.css';

export const metadata: Metadata = { title: 'Monitor', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

// Run now executes inline: up to monitorRunConfig.deadlineMs (240 s) of requests, then grading, storage and alerts.
export const maxDuration = 300;

export default function MonitorPage({ params }: PageProps<'/monitors/[id]'>) {
  return (
    <div className="page">
      <MonitorView params={params} />
    </div>
  );
}

async function MonitorView({ params }: Pick<PageProps<'/monitors/[id]'>, 'params'>) {
  const { id } = await params;
  const user = await requireUser(`/monitors/${id}`);
  const m = await getMonitor(getDb(), user.id, id);
  if (!m) notFound();

  const now = await requestTime();
  const status = monitorStatus(m.runs, m.events, now);
  const latest = latestReading(m.runs);
  const newest = m.runs.at(-1);
  const completed = m.runs.filter((r) => r.status === 'complete').length;
  const failedRuns = m.runs.filter((r) => r.status === 'failed').length;
  const paused = m.status === 'paused';
  const pausedByFailures = paused && (m.events.find((e) => e.kind === 'run_failed')?.detail as RunFailedDetail | null)?.paused;
  const requests = m.prompts.length * m.samplesPerPrompt;
  const sinceChange = runsSinceChange(m.runs, m.events);
  const everChanged = m.events.some((e) => e.kind === 'shift' || e.kind === 'served_model');
  const calibrationTotal = monitorDetectConfig.minBaseline;
  const calibrationDone = Math.min(calibrationRuns(m.runs, m.baselineResetAt), calibrationTotal - 1);

  // When the next run happens, in one sentence under the answer.
  const nextRun = paused
    ? pausedByFailures
      ? 'Paused automatically after repeated failed runs. Fix the cause shown below, then resume.'
      : 'Paused: scheduled runs are off until you resume. Run now still works.'
    : m.schedule === 'manual'
      ? 'Runs only when you press Run now.'
      : m.nextRunAt !== null && m.nextRunAt > now
        ? (
            <>
              Next scheduled run <When ms={m.nextRunAt} now={now} />.
            </>
          )
        : m.nextRunAt !== null
          ? 'A scheduled run is due now and starts the next time the scheduler checks.'
          : null;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ href: '/monitors', label: 'Monitors' }]}
        title={m.name}
        meta={
          <>
            <span className={styles.metaItem}>
              {m.provider === 'mock' ? <SimulatedTag /> : m.providerLabel}
              <code>{m.apiModel}</code>
            </span>
            <span>{SCHEDULE_LABELS[m.schedule]}</span>
            <span>
              Key: {m.keyLabel} (ends in <code>{m.keyLast4}</code>)
            </span>
          </>
        }
        signal={
          <>
            <span className={styles.badges}>
              <StateBadge status={status} />
              {paused ? (
                <Badge size="md" title="Scheduled runs are off until you resume.">
                  Paused
                </Badge>
              ) : null}
            </span>
            {status === 'calibrating' ? (
              <CalibrationProgress done={calibrationDone} total={calibrationTotal} unit="run" />
            ) : completed > 0 ? (
              <HeaderCounter
                value={sinceChange}
                caption={everChanged ? 'runs since last change' : 'runs, no change'}
                label={
                  everChanged
                    ? `${formatPlural(sinceChange, 'completed run')} since the last detected change`
                    : `${formatPlural(sinceChange, 'completed run')}, no change detected`
                }
              />
            ) : null}
          </>
        }
        actions={
          <div className={styles.actions}>
            <RunNow id={m.id} requests={requests} />
            <PauseResume id={m.id} paused={paused} />
            <LinkButton href={`/monitors/${m.id}/edit`} variant="quiet">
              Edit
            </LinkButton>
          </div>
        }
      />

      <div className={`section ${styles.overview}`}>
        {/* The answer, on the flush panel parts: the headline, when it runs next and the links in the body
            (the type of a public model's "Has it changed?", detail-page.module.css); the state in words in
            the foot band. */}
        <Panel flush aria-labelledby="answer-title">
          <PanelBody className={layout.answer}>
            <h2 id="answer-title" className="visually-hidden">
              Has it changed?
            </h2>
            <p className={`section-title ${layout.answerHeadline}`}>{headline(status, m).replace(/\.$/, '')}</p>
            {nextRun ? <p className={layout.answerDetail}>{nextRun}</p> : null}
            <p className={layout.links}>
              {m.events.length > 0 ? (
                <Link href="#events-heading" className="link-standalone">
                  See the events
                </Link>
              ) : null}
              <Link href="/docs/alerts" className="link-standalone">
                How alerts work
              </Link>
            </p>
          </PanelBody>
          {/* While calibrating, and before any run, the headline already says it all. */}
          {status === 'calibrating' || status === 'no_data' ? null : (
            <PanelFoot
              note={
                <span className={layout.answerMeaning}>
                  <StateBadge status={status} size="sm" /> <span>{MONITOR_STATE_MEANINGS[status]}</span>
                </span>
              }
            />
          )}
        </Panel>

        {newest?.status === 'failed' ? (
          <Callout variant="changed" word="Run failed" title="The latest run did not finish" titleAs="h2">
            <p>{newest.error}</p>
            <p>
              Failed runs are never counted as failed tests. Fix the cause, then press Run now to check
              {paused ? ' and resume the monitor' : ''}.
            </p>
          </Callout>
        ) : null}

        <StatGroup label="Latest figures">
          <Stat
            label="Latest pass rate"
            value={formatPercent(latest?.passRate)}
            interval={latest?.ciLow != null && latest.ciHigh != null ? formatInterval('share', latest.ciLow, latest.ciHigh) : undefined}
            note={latest ? `${formatPlural(latest.n, 'valid sample')}` : 'No finished run yet'}
          />
          <Stat
            label="Baseline"
            value={latest?.baseline != null ? formatPercent(latest.baseline) : 'Calibrating'}
            note={
              latest?.baseline == null
                ? `Needs ${formatPlural(monitorDetectConfig.minBaseline, 'finished run')}`
                : m.baselineResetAt
                  ? `From runs since the reset on ${formatDay(m.baselineResetAt)}`
                  : 'The normal level the latest run was compared with'
            }
          />
          <Stat label="Runs" value={formatCount(completed)} note={failedRuns > 0 ? `finished, plus ${failedRuns} failed` : 'finished'} />
          <Stat
            label="Last run"
            value={m.lastRunAt !== null ? <When ms={m.lastRunAt} now={now} /> : 'Never'}
            note={`${formatPlural(m.prompts.length, 'prompt')} × ${formatPlural(m.samplesPerPrompt, 'sample')} = ${formatPlural(requests, 'request')}`}
          />
        </StatGroup>
      </div>

      <section className="section" aria-labelledby="chart-heading">
        <h2 id="chart-heading" className="section-title">
          Pass rate
        </h2>
        {m.runs.length > 0 ? (
          <div className={styles.chart}>
            <RunChart runs={m.runs} events={m.events} />
          </div>
        ) : (
          <EmptyState title="No runs yet">
            The chart starts with the first run. Each run adds one point, with its interval and the baseline.
          </EmptyState>
        )}
      </section>

      <section className="section" aria-labelledby="prompts-heading">
        <h2 id="prompts-heading" className="section-title">
          Prompts
        </h2>
        <p className="section-intro">
          Pass counts in the latest finished run against the baseline, per prompt. A prompt whose text or checks you edit starts a new
          history.
        </p>
        <PromptResults prompts={m.prompts} latestSamples={m.latestSamples} />
      </section>

      <section className="section" aria-labelledby="events-heading">
        <h2 id="events-heading" className="section-title">
          Events
        </h2>
        {m.events.length > 0 ? (
          <EventHistory events={m.events} />
        ) : (
          <EmptyState title="No events yet">Changes, one-run anomalies, model swaps and failed runs are listed here.</EmptyState>
        )}
      </section>

      <section className="section" aria-labelledby="setup-heading">
        <h2 id="setup-heading" className="section-title">
          Setup
        </h2>
        <DataTable caption="Monitor settings" hideCaption className={styles.setup}>
          <thead>
            <tr>
              <th scope="col">Setting</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Sensitivity</th>
              <td>
                {SENSITIVITY_LABELS[m.sensitivity]}: {falseAlarmRate(monitorSensitivity[m.sensitivity])} of a model that never changes
              </td>
            </tr>
            <tr>
              <th scope="row">Samples per prompt</th>
              <td>{m.samplesPerPrompt}</td>
            </tr>
            <tr>
              <th scope="row">Output token cap</th>
              <td>{formatCount(m.maxOutputTokens)} per request</td>
            </tr>
            <tr>
              <th scope="row">System prompt</th>
              <td>{m.system ? <pre className={`code-block ${styles.code}`}>{m.system}</pre> : 'None'}</td>
            </tr>
          </tbody>
        </DataTable>
        {/* What can be done to this monitor as a whole, under its setup at the table's right edge, as the
            page's own actions sit at the right of the header. */}
        <div role="group" aria-labelledby="setup-heading" className={styles.manage}>
          <Confirm
            trigger="Reset baseline"
            tone="primary"
            align="end"
            confirmLabel="Reset baseline"
            action={resetBaseline}
            fields={{ id: m.id }}
            done={`Baseline reset. The next ${formatPlural(monitorDetectConfig.minBaseline, 'run')} set the new normal.`}
          >
            <p>
              Accept the model’s current behaviour as normal. Later runs are compared only with runs from now on, so the next{' '}
              {formatPlural(monitorDetectConfig.minBaseline, 'run')} calibrate and no change can be flagged until they finish.
            </p>
            <p>Past runs and events stay on this page.</p>
          </Confirm>
          <Confirm trigger="Delete monitor" confirmLabel={`Delete “${m.name}”`} action={deleteMonitor} fields={{ id: m.id }} align="end">
            <p>
              Delete “{m.name}”? Its {formatPlural(m.prompts.length, 'prompt')}, every run, every stored reply and its event history
              are deleted, and its alerts stop. This cannot be undone.
            </p>
          </Confirm>
        </div>
      </section>
    </>
  );
}
