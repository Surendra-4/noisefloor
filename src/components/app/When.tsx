import { formatDay } from '../format';
import { formatRelative } from './time';

/** A relative time ("3 h ago") with the exact UTC date and time in the tooltip and the machine-readable value. */
export function When({ ms, now }: { ms: number; now: number }) {
  return (
    <time dateTime={new Date(ms).toISOString()} title={formatDay(ms, { time: true })}>
      {formatRelative(ms, now)}
    </time>
  );
}
