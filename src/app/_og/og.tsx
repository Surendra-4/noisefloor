/**
 * Share images (1200×630): white ground inside one hairline, the brand, a title, one sentence, the
 * state badge, and one record line when real per-question outcomes exist. Satori (next/og) reads
 * neither OKLCH nor woff2, so the palette below is the token hex values (keep it in step with
 * src/styles/tokens.css by hand) and Inter ships here as static TTF instances (SIL OFL, licence beside
 * them).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import type { STATUS_BADGES } from '@/components/StateBadge';
import { site } from '@/config/site';
import type { ItemOutcome } from '@/db/read-models';
import { BrandMark } from './BrandMark';

export const OG_SIZE = { width: 1200, height: 630 };

const PAD = 64;
/** Content width: the image less its padding. */
const INNER = OG_SIZE.width - 2 * PAD;

const C = {
  bg: '#FFFFFF',
  text: '#0F172A',
  muted: '#475569',
  subtle: '#64748B',
  border: '#E2E8F0',
  bgMuted: '#F1F5F9',
  borderControl: '#8391A7',
  line: '#334155',
  changeMark: '#DC2626',
};

export type Tone = 'ok' | 'watch' | 'changed' | 'notice' | 'idle';
type Shape = (typeof STATUS_BADGES)[keyof typeof STATUS_BADGES]['shape'];

/** Tone to state colours: ok = no change, watch = watching, changed, notice = calibrating, idle = no data. */
const STATES: Record<Tone, { mark: string; text: string; tint: string; border: string; shape: Shape }> = {
  ok: { mark: '#16A34A', text: '#15803D', tint: '#F0FDF4', border: '#BBF7D0', shape: 'circle' },
  watch: { mark: '#D97706', text: '#B45309', tint: '#FFFBEB', border: '#FDE68A', shape: 'diamond' },
  changed: { mark: '#DC2626', text: '#B91C1C', tint: '#FEF2F2', border: '#FECACA', shape: 'triangle' },
  notice: { mark: '#475569', text: '#475569', tint: '#F1F5F9', border: '#CBD5E1', shape: 'half' },
  idle: { mark: '#64748B', text: '#64748B', tint: '#F8FAFC', border: '#E2E8F0', shape: 'square' },
};

// Paths from the project root, as the opengraph-image docs show for local assets: the build traces each
// literal `join(process.cwd(), …)`, while a `new URL(…, import.meta.url)` path breaks in the built output.
const fonts = Promise.all([
  readFile(join(process.cwd(), 'src/app/_og/fonts/Inter-Regular.ttf')),
  readFile(join(process.cwd(), 'src/app/_og/fonts/Inter-SemiBold.ttf')),
]);

export interface ShareImageProps {
  /** The headline, or the model or change name. At most two lines. */
  title: string;
  /** The finding, one sentence. */
  sentence: string;
  /** The state badge. `shape` defaults to the tone's usual shape. */
  badge?: { word: string; tone: Tone; shape?: Shape };
  /** Plain words after the badge, e.g. "12 days since last change". */
  note?: string;
  /** One record: each suite item's failed share (0..1) in suite order, null where no valid sample. Omit when there is none. */
  outcomes?: readonly ItemOutcome[] | null;
  /** A change was detected on the record's day: the line ends in the change stem. */
  changed?: boolean;
  simulated?: boolean;
  /** Bottom-left, e.g. the vendor. */
  meta?: string;
  /** Bottom-right: the run date, e.g. "Last run 24 December 2026". */
  foot?: string;
}

export async function shareImage(p: ShareImageProps) {
  const [regular, semibold] = await fonts;
  return new ImageResponse(<ShareCard {...p} />, {
    ...OG_SIZE,
    fonts: [
      { name: 'Inter', data: regular, weight: 400, style: 'normal' },
      { name: 'Inter', data: semibold, weight: 600, style: 'normal' },
    ],
  });
}

/** A number and its unit stay on one line ("+12.2 pts" never breaks before "pts"). */
const keepUnits = (text: string) => text.replace(/(\d) (pts|points?|tokens\/s|tokens|ms|s)\b/g, '$1\u00a0$2');

function ShareCard({ title, sentence, badge, note, outcomes, changed, simulated, meta, foot }: ShareImageProps) {
  const record = outcomes && outcomes.some((o) => o !== null) ? outcomes : null;
  /** Past about two lines at 64px; such titles step down to 52px so more of them shows. */
  const long = title.length > 56;
  /**
   * A finding with its interval needs three lines, and above a record line the card then has room for one
   * line of title: a name long enough to wrap (a model served by a named host) is set smaller instead.
   */
  const tight = record !== null && !long && title.length > 32;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        width: '100%',
        height: '100%',
        padding: PAD,
        background: C.bg,
        color: C.text,
        fontFamily: 'Inter',
      }}
    >
      {/* The frame, drawn over the edge so it takes no width from the content. */}
      <div style={{ display: 'flex', position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, border: `1px solid ${C.border}` }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandMark size={40} />
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, letterSpacing: -0.64, lineHeight: 1 }}>{site.name}</div>
        </div>
        {simulated ? <SimulatedTag /> : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, padding: '24px 0' }}>
        <div
          style={{
            display: 'block',
            fontSize: long ? 52 : tight ? 48 : 64,
            fontWeight: 600,
            lineHeight: 1.1,
            letterSpacing: long ? -1.46 : tight ? -1.34 : -1.79,
            // Balancing a title that will be clipped would push its end out of view, and clamping a balanced
            // title adds a false "…" when it fills exactly two lines. So: a short title is balanced and never
            // clamped; a long one wraps normally and is clamped to two lines.
            textWrap: long ? 'wrap' : 'balance',
            ...(long ? { lineClamp: 2 } : {}),
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: 'block',
            marginTop: 20,
            fontSize: 30,
            lineHeight: 1.4,
            color: C.muted,
            lineClamp: record && long ? 2 : 3,
          }}
        >
          {keepUnits(sentence)}
        </div>
        {badge || note ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 32 }}>
            {badge ? <Badge {...badge} /> : null}
            {note ? <div style={{ display: 'flex', fontSize: 26, color: C.muted }}>{note}</div> : null}
          </div>
        ) : null}
      </div>

      {record ? <RecordLineArt outcomes={record} changed={changed} /> : null}
      {meta || foot ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: record ? 20 : 0,
            fontSize: 24,
            lineHeight: 1.2,
            color: C.subtle,
          }}
        >
          <div style={{ display: 'flex' }}>{meta ?? ''}</div>
          <div style={{ display: 'flex' }}>{foot ?? ''}</div>
        </div>
      ) : null}
    </div>
  );
}

function SimulatedTag() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: 40,
        padding: '0 16px',
        borderRadius: 8,
        background: C.bgMuted,
        border: `2px dashed ${C.borderControl}`,
        color: C.muted,
        fontSize: 22,
        fontWeight: 600,
        lineHeight: 1,
      }}
    >
      Simulated
    </div>
  );
}

function Badge({ word, tone, shape }: { word: string; tone: Tone; shape?: Shape }) {
  const s = STATES[tone];
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        height: 56,
        padding: '0 24px 0 20px',
        borderRadius: 999,
        background: s.tint,
        border: `1px solid ${s.border}`,
      }}
    >
      <StateShape shape={shape ?? s.shape} color={s.mark} size={24} />
      <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, lineHeight: 1, color: s.text }}>{word}</div>
    </div>
  );
}

/** The state shapes of StateBadge, drawn for the renderer (no CSS classes here). */
function StateShape({ shape, color, size }: { shape: Shape; color: string; size: number }) {
  const box = { width: size, height: size, viewBox: '0 0 12 12' };
  switch (shape) {
    case 'circle':
      return (
        <svg {...box}>
          <circle cx="6" cy="6" r="5" fill={color} />
        </svg>
      );
    case 'diamond':
      return (
        <svg {...box}>
          <path d="M6 0.6L11.4 6 6 11.4 0.6 6z" fill={color} />
        </svg>
      );
    case 'triangle':
      return (
        <svg {...box}>
          <path d="M6 0.8L11.6 11H0.4z" fill={color} />
        </svg>
      );
    case 'half':
      return (
        <svg {...box}>
          <circle cx="6" cy="6" r="4.6" fill="none" stroke={color} strokeWidth="1.6" />
          <path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill={color} />
        </svg>
      );
    case 'square':
      return (
        <svg {...box}>
          <rect x="1.3" y="1.3" width="9.4" height="9.4" rx="1" fill="none" stroke={color} strokeWidth="1.6" strokeDasharray="2.4 1.6" />
        </svg>
      );
    case 'spike':
      return (
        <svg {...box}>
          <path d="M0.5 9.5h3L6 0.8 8.5 9.5h3" fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg {...box}>
          <path d="M3.2 0.9h5.6L11.6 6 8.8 11.1H3.2L0.4 6z" fill={color} />
        </svg>
      );
  }
}

/** Record-line geometry at share size: level for a pass, a V per failure, a gap for an API error. */
const LINE = { height: 56, base: 12, depth: 40, stroke: 3 };

/** The record line's path across `width`: question i owns one equal slot; the pen lifts over a null. */
function recordLinePath(outcomes: readonly ItemOutcome[], width: number, base: number, depth: number): string {
  const slot = width / outcomes.length;
  const n = (v: number) => Number(v.toFixed(2));
  let d = '';
  let penDown = false;
  outcomes.forEach((o, i) => {
    if (o === null) {
      penDown = false;
      return;
    }
    const x0 = i * slot;
    if (!penDown) {
      d += `M${n(x0)} ${base}`;
      penDown = true;
    }
    if (o > 0) {
      const dip = depth * Math.max(0.5, Math.min(1, o));
      d += `L${n(x0 + slot / 2)} ${n(base + dip)}L${n(x0 + slot)} ${base}`;
    } else {
      d += `H${n(x0 + slot)}`;
    }
  });
  return d;
}

function RecordLineArt({ outcomes, changed }: { outcomes: readonly ItemOutcome[]; changed?: boolean }) {
  const { height, base, depth, stroke } = LINE;
  const end = INNER - 6;
  return (
    <svg width={INNER} height={height} viewBox={`0 0 ${INNER} ${height}`}>
      <path
        d={recordLinePath(outcomes, INNER, base, depth)}
        fill="none"
        stroke={C.line}
        strokeWidth={stroke}
        strokeLinejoin="round"
        strokeLinecap="butt"
      />
      {changed ? (
        <>
          <path d={`M${end} 6V${height}`} stroke={C.changeMark} strokeWidth={4} />
          <circle cx={end} cy={6} r={6} fill={C.changeMark} />
        </>
      ) : null}
    </svg>
  );
}
