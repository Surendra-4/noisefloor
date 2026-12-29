import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { LinkButton } from '@/components/Button';
import { DataTable } from '@/components/DataTable';
import { LinkPending } from '@/components/LinkPending';
import { Meter } from '@/components/Meter';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelBody, PanelFoot, PanelHead } from '@/components/Panel';
import { SimulatedTag } from '@/components/SimulatedTag';
import { StateBadge } from '@/components/StateBadge';
import { Trace } from '@/components/charts/Trace';
import { formatInterval, formatPercent, formatPlural } from '@/components/format';
import { AlertIcon, CheckIcon, ChevronRightIcon, PlusIcon } from '@/components/icons';
import { When } from '@/components/app/When';
import { requestTime } from '@/components/app/time';
import { SCHEDULE_LABELS } from '@/components/app/monitor-labels';
import { latestReading, monitorStatus } from '@/components/app/monitor-state';
import { monitorDetectConfig, planLimits } from '@/config/monitoring';
import { getDb } from '@/db/client';
import { listProviderKeys } from '@/server/accounts/keys';
import { requireUser } from '@/server/auth/current-user';
import { getMonitor, listMonitors, type MonitorSummary } from '@/server/monitors/queries';
import styles from './monitors.module.css';

export const metadata: Metadata = { title: 'Your monitors', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

/** Runs drawn in each row's trace. */
const TRACE_RUNS = 30;
/** The trace's size in the Recent runs column, and drawn across a phone row (scaled to the row's width). */
const TRACE = { width: 128, height: 32 };
const TRACE_WIDE = { width: 358, height: 32 };

const DESCRIPTION = 'Your own prompts, sent to the model you depend on with your own key, and checked against their own history.';

export default function MonitorsPage() {
  return (
    <div className="page">
      <MonitorList />
    </div>
  );
}

async function MonitorList() {
  const user = await requireUser('/monitors');
  const db = getDb();
  const [monitors, keys] = await Promise.all([listMonitors(db, user.id), listProviderKeys(db, user.id)]);
  if (monitors.length === 0) {
    return (
      <>
        <PageHeader title="Monitors" description={DESCRIPTION} />
        <FirstRun hasKey={keys.length > 0} />
      </>
    );
  }

  // The summaries carry only the latest run; each monitor's detail read has the recent runs and events for the row.
  const details = await Promise.all(monitors.map((m) => getMonitor(db, user.id, m.id)));
  const now = await requestTime();
  const atLimit = monitors.length >= planLimits.monitors;

  return (
    <>
      <PageHeader
        title="Monitors"
        description={DESCRIPTION}
        meta={
          <>
            {/* The count against the plan as a meter; the plan's name follows it on the same line. */}
            <span className={styles.plan}>
              <Meter value={monitors.length} max={planLimits.monitors}>
                {monitors.length} of {formatPlural(planLimits.monitors, 'monitor')}
              </Meter>
              <span>on the free beta plan</span>
            </span>
            <span>Up to {formatPlural(planLimits.promptsPerMonitor, 'prompt')} each</span>
            {atLimit ? <span>Delete a monitor to add another</span> : null}
          </>
        }
        actions={
          atLimit ? null : (
            <LinkButton href="/monitors/new" icon={<PlusIcon size={16} />} iconPosition="start">
              New monitor
            </LinkButton>
          )
        }
      />
      <DataTable caption="Your monitors" hideCaption className={styles.list}>
        <thead>
          <tr>
            <th scope="col" className={styles.nameHead}>
              Monitor
            </th>
            <th scope="col" className={styles.traceHead}>
              Recent runs
            </th>
            <th scope="col" data-num className={styles.rateHead}>
              Pass rate
            </th>
            <th scope="col" className={styles.stateHead}>
              State
            </th>
            <th scope="col" className={styles.timesHead}>
              Last run
            </th>
            <th scope="col" className={styles.scheduleHead}>
              Schedule
            </th>
            <th scope="col" data-chevron>
              <span className="visually-hidden">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {monitors.map((m, i) => {
            const d = details[i];
            return d ? <Row key={m.id} monitor={m} detail={d} now={now} /> : null;
          })}
        </tbody>
      </DataTable>
    </>
  );
}

type Detail = NonNullable<Awaited<ReturnType<typeof getMonitor>>>;

const EVENT_WORDS = {
  shift: (down: boolean) => `Pass rate ${down ? 'fell' : 'rose'}`,
  anomaly: () => 'One run far outside normal',
  served_model: () => 'A different model answered',
  run_failed: () => 'A run failed',
} as const;

/**
 * One monitor, in the order of the site's other model rows: name with its model | recent runs |
 * pass rate | state | last run | schedule | chevron. Phones stack it like the home results: name and
 * state; model and pass rate; the trace across the row; then when it last ran.
 */
function Row({ monitor: m, detail, now }: { monitor: MonitorSummary; detail: Detail; now: number }) {
  const { runs, events, baselineResetAt } = detail;
  const status = monitorStatus(runs, events, now, baselineResetAt);
  const latest = latestReading(runs);
  const trace = runs
    .filter((r) => r.status === 'complete' && r.passRate !== null)
    .slice(-TRACE_RUNS)
    .map((r) => ({ day: r.id, value: r.passRate!, anomaly: r.anomaly }));
  const traceTitle = trace.length > 1 ? `Pass rate over the last ${formatPlural(trace.length, 'finished run')}` : undefined;
  const flag = m.recentEvent;
  const paused = m.status === 'paused';

  return (
    <tr className={styles.row}>
      <th scope="row" className={styles.identity}>
        <Link href={`/monitors/${m.id}`} className={styles.name} data-row-link>
          {m.name}
          <LinkPending />
        </Link>
        <span className={styles.sub}>
          {m.provider === 'mock' ? <SimulatedTag /> : m.providerLabel}
          <span aria-hidden="true">·</span>
          <code className={styles.model}>{m.apiModel}</code>
        </span>
      </th>
      <td className={styles.trace}>
        <Trace points={trace.length > 1 ? trace : []} title={traceTitle} {...TRACE} />
        {trace.length > 1 ? (
          <span className={styles.traceWide}>
            <Trace points={trace} title={traceTitle} {...TRACE_WIDE} />
          </span>
        ) : null}
      </td>
      <td className={styles.rate} data-num>
        {latest ? (
          <>
            <span data-main="">
              {formatPercent(latest.passRate)}
              <span className={styles.rateWord}> pass rate</span>
            </span>
            {latest.ciLow != null && latest.ciHigh != null ? (
              <span data-sub="" className={styles.interval}>
                <span className="visually-hidden">95% interval </span>
                {formatInterval('share', latest.ciLow, latest.ciHigh)}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <span data-main="" className={styles.missing} aria-hidden="true">
              –
            </span>
            <span data-sub="">No finished run</span>
          </>
        )}
      </td>
      <td className={styles.state}>
        <span className={styles.badges}>
          <StateBadge status={status} size="sm" />
          {paused ? <Badge title="Scheduled runs are off until you resume.">Paused</Badge> : null}
        </span>
        {flag ? (
          <span className={styles.flag} data-kind={flag.kind}>
            <AlertIcon size={14} />
            <span>
              {EVENT_WORDS[flag.kind](flag.direction === 'down')},{' '}
              <span className={styles.flagWhen}>
                <When ms={flag.createdAt} now={now} />
              </span>
            </span>
          </span>
        ) : null}
      </td>
      <td className={styles.times}>
        <span className={styles.primary}>
          <span className={styles.phoneLabel}>Last run </span>
          {m.lastRunAt !== null ? <When ms={m.lastRunAt} now={now} /> : 'Never'}
        </span>
        <span data-sub="" className={styles.next}>
          {paused ? (
            'Scheduled runs off'
          ) : m.nextRunAt === null ? (
            'Next: when you run it'
          ) : m.nextRunAt <= now ? (
            'Next: due now'
          ) : (
            <>
              Next <When ms={m.nextRunAt} now={now} />
            </>
          )}
        </span>
      </td>
      <td className={styles.schedule}>
        <span className={styles.primary}>{SCHEDULE_LABELS[m.schedule]}</span>
        <span data-sub="">
          {formatPlural(m.promptCount, 'prompt')} × {formatPlural(m.samplesPerPrompt, 'sample')}
        </span>
      </td>
      <td data-chevron className={styles.chevron} aria-hidden="true">
        <ChevronRightIcon size={16} />
      </td>
    </tr>
  );
}

/**
 * The first-run state: three steps in order on the flush panel parts. The first unfinished step holds the
 * page's one primary button; a later step's way in is a plain link until its turn comes.
 */
function FirstRun({ hasKey }: { hasKey: boolean }) {
  return (
    <Panel flush aria-labelledby="first-run-heading">
      <PanelHead
        title="Set up your first monitor"
        titleId="first-run-heading"
        intro="A monitor sends your prompts to a model again and again, grades every reply with your checks, and alerts you when the pass rate moves more than its normal run-to-run variation. It takes about five minutes."
      />
      <PanelBody>
        <ol className={styles.steps}>
          <li className={styles.step} data-done={hasKey ? '' : undefined}>
            <span className={styles.marker} aria-hidden="true">
              {hasKey ? <CheckIcon size={14} /> : '1'}
            </span>
            <h3 className="component-title">Add provider key</h3>
            <p className={styles.stepText}>
              Monitors call the model on your own API key, so you pay your provider directly. Keys are stored encrypted.
            </p>
            <div className={styles.stepAction}>
              {hasKey ? (
                <p className={styles.stepDone}>
                  <Badge tone="ok" size="md" icon={<CheckIcon size={12} />}>
                    Done
                  </Badge>
                  You have a key saved.
                </p>
              ) : (
                <LinkButton href="/account#keys">Add provider key</LinkButton>
              )}
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.marker} aria-hidden="true">
              2
            </span>
            <h3 className="component-title">Write prompts and checks</h3>
            <p className={styles.stepText}>
              Use the prompts your product depends on, each with pass/fail checks such as “contains”, “is valid JSON” or “answer
              equals”.
            </p>
            <div className={styles.stepAction}>
              {hasKey ? (
                <LinkButton href="/monitors/new">Create monitor</LinkButton>
              ) : (
                <Link href="/monitors/new" className={`link-standalone ${styles.stepLink}`}>
                  Create monitor
                </Link>
              )}
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.marker} aria-hidden="true">
              3
            </span>
            <h3 className="component-title">Pick a schedule</h3>
            <p className={styles.stepText}>
              Hourly or daily. The first {monitorDetectConfig.minBaseline} runs learn what normal looks like; after that, a change beyond
              normal variation sends an alert.
            </p>
            <div className={styles.stepAction}>
              <Link href="/docs/alerts" className={`link-standalone ${styles.stepLink}`}>
                How alerts work
              </Link>
            </div>
          </li>
        </ol>
      </PanelBody>
      <PanelFoot
        note={
          <>
            New to writing checks? <Link href="/docs/checks">Read the check reference</Link>.
          </>
        }
      />
    </Panel>
  );
}
