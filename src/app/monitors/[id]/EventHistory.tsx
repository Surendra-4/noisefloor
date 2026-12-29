import { Badge } from '@/components/Badge';
import { formatDay, formatPercent, formatPoints, formatPValue, shownDifference } from '@/components/format';
import { AlertIcon } from '@/components/icons';
import { MONITOR_EVENT_BADGES } from '@/components/app/monitor-state';
import type { FailedDelivery } from '@/server/alerts/failures';
import type { ChangeDetail, RunFailedDetail, ServedModelDetail } from '@/server/monitors/alerts';
import type { MonitorEvent } from '@/server/monitors/queries';
import styles from './monitor.module.css';

/**
 * Newest first: flagged changes with their numbers, and failed runs with their reasons, each with the
 * channels its alert did not reach. Rows like the public change log.
 */
export function EventHistory({ events }: { events: MonitorEvent[] }) {
  return (
    <ol className={styles.events} aria-label="Events, newest first">
      {events.map((e) => (
        <li key={e.id} className={styles.event}>
          <time dateTime={new Date(e.createdAt).toISOString()} className={styles.eventTime}>
            {formatDay(e.createdAt, { time: true })}
          </time>
          <span className={styles.eventKind}>
            {e.kind === 'run_failed' ? (
              // A failed run is an error to fix, not a detection: the alert icon and the error colour.
              <Badge tone="changed" icon={<AlertIcon size={12} />}>
                Run failed
              </Badge>
            ) : (
              <Badge tone={MONITOR_EVENT_BADGES[e.kind].tone} shape={MONITOR_EVENT_BADGES[e.kind].shape} title={MONITOR_EVENT_BADGES[e.kind].meaning}>
                {MONITOR_EVENT_BADGES[e.kind].word}
              </Badge>
            )}
          </span>
          <div className={styles.eventWhat}>
            <EventBody event={e} />
            {e.failedDeliveries.map((f) => (
              <Undelivered key={f.channelId} failure={f} />
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Undelivered({ failure: f }: { failure: FailedDelivery }) {
  return (
    <p className={styles.undelivered}>
      <AlertIcon size={14} />
      <span>
        Alert not delivered {f.channelKind === 'email' ? 'by email' : `to “${f.channelLabel}”`} on{' '}
        {formatDay(f.at, { time: true })}. {f.reason}
      </span>
    </p>
  );
}

function EventBody({ event: e }: { event: MonitorEvent }) {
  if (e.kind === 'run_failed') {
    const d = e.detail as RunFailedDetail | null;
    return (
      <>
        <p className={styles.eventTitle}>The run did not finish</p>
        {d?.error ? <p className={styles.eventText}>{d.error}</p> : null}
        {d?.paused ? (
          <p className={styles.eventText}>
            After {d.consecutiveFailures} failed runs in a row the monitor was paused; resume it once the cause is fixed.
          </p>
        ) : null}
      </>
    );
  }
  if (e.kind === 'served_model') {
    const d = e.detail as ServedModelDetail | null;
    return (
      <>
        <p className={styles.eventTitle}>The provider reported a different model serving your requests</p>
        <p className={styles.eventText}>
          <code>{d?.before}</code> before, <code>{d?.after}</code> now. The same model name can be moved to a new version without
          notice.
        </p>
      </>
    );
  }
  const movers = ((e.detail as ChangeDetail | null)?.movers ?? []).filter((m) => (e.direction === 'down' ? m.delta < 0 : m.delta > 0)).slice(0, 3);
  // The same figure as the alert: the difference between the two rates as shown.
  const change = e.before !== null && e.after !== null ? shownDifference(e.before, e.after) : e.delta;
  return (
    <>
      <p className={styles.eventTitle}>
        {e.kind === 'anomaly' ? 'One run far outside normal' : `Sustained ${e.direction === 'down' ? 'drop' : 'rise'}`}: pass rate{' '}
        {formatPercent(e.before)} → {formatPercent(e.after)}
      </p>
      <p className={styles.eventText}>
        {formatPoints(change)}
        {e.ciLow !== null && e.ciHigh !== null ? `, 95% interval ${formatPoints(e.ciLow)} to ${formatPoints(e.ciHigh)}` : ''}
        {e.pValue !== null ? `, p ${formatPValue(e.pValue).startsWith('<') ? '' : '= '}${formatPValue(e.pValue)}` : ''}.
      </p>
      {movers.length > 0 ? (
        <p className={styles.eventText}>
          Moved most:{' '}
          {movers.map((m, i) => (
            <span key={m.name}>
              {i > 0 ? '; ' : ''}“{m.name}” {m.before.k}/{m.before.n} → {m.after.k}/{m.after.n} passed
            </span>
          ))}
          .
        </p>
      ) : null}
    </>
  );
}
