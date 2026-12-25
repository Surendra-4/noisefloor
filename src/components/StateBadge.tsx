import { RECENT_CHANGE_DAYS, type ChangeKind, type ModelStatus } from '@/db/read-models';
import { Badge, type StateShape } from './Badge';

type Tone = 'ok' | 'watch' | 'changed' | 'notice' | 'idle';
type Shape = Exclude<StateShape, 'dot'>;

interface BadgeSpec {
  word: string;
  tone: Tone;
  shape: Shape;
  /** One plain sentence; shown as the badge's title and usable as a legend line. */
  meaning: string;
}

/** State word, colour and shape for each model state. Colour never travels alone. */
export const STATUS_BADGES: Record<ModelStatus, BadgeSpec> = {
  stable: { word: 'No change', tone: 'ok', shape: 'circle', meaning: 'No change detected beyond normal variation.' },
  watching: {
    word: 'Watching',
    tone: 'watch',
    shape: 'diamond',
    meaning: 'An unusual run of days that has not reached the alarm threshold.',
  },
  changed: {
    word: 'Changed',
    tone: 'changed',
    shape: 'triangle',
    meaning: `A behaviour change (a sustained shift or an alias re-point) was detected in the last ${RECENT_CHANGE_DAYS} days.`,
  },
  calibrating: {
    word: 'Calibrating',
    tone: 'notice',
    shape: 'half',
    meaning: 'Still measuring normal variation; no change can be flagged yet.',
  },
  no_data: { word: 'No data', tone: 'idle', shape: 'square', meaning: 'Tracked, but no completed run yet.' },
};

/** State word, colour and shape for each kind of change event. */
export const CHANGE_BADGES: Record<ChangeKind, BadgeSpec> = {
  shift: { word: 'Shift', tone: 'changed', shape: 'triangle', meaning: 'A sustained move in a metric.' },
  alias: {
    word: 'Re-pointed',
    tone: 'changed',
    shape: 'hexagon',
    meaning: 'The model alias now serves a different underlying model.',
  },
  anomaly: { word: 'One-day', tone: 'watch', shape: 'spike', meaning: 'A single day far outside normal variation.' },
};

export type StateBadgeProps = (
  | { /** A model's state today. */ status: ModelStatus; kind?: never }
  | { /** The kind of a change event. */ kind: ChangeKind; status?: never }
) & {
  /** sm for dense rows and tables; md elsewhere. */
  size?: 'sm' | 'md';
};

/** A model state or change kind as a Badge: shape + word. sm is plain for tables and lists; md is a tinted pill. */
export function StateBadge({ status, kind, size = 'md' }: StateBadgeProps) {
  const spec = status ? STATUS_BADGES[status] : CHANGE_BADGES[kind!];
  return (
    <Badge tone={spec.tone} shape={spec.shape} size={size} title={spec.meaning}>
      {spec.word}
    </Badge>
  );
}
