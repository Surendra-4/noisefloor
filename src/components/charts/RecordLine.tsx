/**
 * The record line: one model's answers to every suite question on one day, drawn as a single
 * line. A passed answer keeps the line level, a failed answer dips, a provider error lifts the pen
 * (a gap: a failed API call is never drawn as a dip). Server-rendered SVG, no client JavaScript.
 *
 * Usage in a results table:
 *   <th scope="col"><span className="visually-hidden">Today's 144 questions</span><RecordScale categories={…} /></th>
 *   <td><RecordLine outcomes={…} changed={…} label={…} /></td>
 * and one <RecordKey /> beside the table heading. On the home page only, also pass reveal={rowIndex}.
 *
 * `label` is built by the caller: "{qf} of {qn} scored answers failed" + ", {rf} of {rn} over-refusal
 * checks failed" (when rf > 0) + ", {e} API error(s), not scored" (when e > 0) + ". Change detected."
 * (when changed). qn excludes provider errors.
 *
 * Pass `itemHref` and every failed answer becomes a link over its dip, named for the question
 * ("Math, question 12: Compute 47 + 38…"), with the same dark tooltip as the model page shown on hover
 * (CSS only). Those links sit above a table row's stretched link and stay out of the tab order. The
 * model page uses `RecordLineExplorer` instead: the same line, operable from the keyboard as one tab stop.
 */
import type { CSSProperties, ReactNode } from 'react';
import { CORE_SUITE, type SuiteItem } from '@/core/suite';
import { CATEGORIES } from '@/core/suite/categories';
import type { ItemOutcome } from '@/db/read-models';
import { dipDepth, RECORD_BASE, RECORD_SLOT, slotStyle } from './record-geometry';
import { RecordExplorer } from './RecordExplorer';
import styles from './RecordLine.module.css';

/** The path data for one record: level through passed slots, a V for failed slots, a gap for null. */
export function buildRecordPath(outcomes: readonly ItemOutcome[]): string {
  let d = '';
  let penX: number | null = null; // where the pen is, or null when lifted
  outcomes.forEach((o, i) => {
    const x = i * RECORD_SLOT;
    if (o === null) {
      if (penX !== null && penX < x) d += `H${x}`;
      penX = null;
      return;
    }
    if (penX === null) {
      d += `M${x} ${RECORD_BASE}`;
      penX = x;
    }
    if (o > 0) {
      const depth = dipDepth(o);
      const half = RECORD_SLOT / 2;
      if (penX < x) d += `H${x}`;
      d += `l${half} ${depth}l${half} -${depth}`;
      penX = x + RECORD_SLOT;
    }
  });
  const end = outcomes.length * RECORD_SLOT;
  if (penX !== null && penX < end) d += `H${end}`;
  return d;
}

/** Vertical guides at each category start after the first, as x positions in viewBox units. */
export function buildGuidePath(counts: readonly number[]): string {
  let at = 0;
  let d = '';
  counts.slice(0, -1).forEach((count) => {
    at += count;
    d += `M${at * RECORD_SLOT} -14V42`;
  });
  return d;
}

/** Question counts per category, in suite order. */
const SUITE_COUNTS: readonly number[] = (() => {
  const counts: number[] = [];
  let last: string | null = null;
  for (const item of CORE_SUITE.items) {
    if (item.category === last) counts[counts.length - 1] += 1;
    else counts.push(1);
    last = item.category;
  }
  return counts;
})();
const SUITE_GUIDES = buildGuidePath(SUITE_COUNTS);

/** Longest prompt excerpt in a question's name, in characters before the ellipsis. */
const EXCERPT_MAX = 56;

/** The answer-format instruction that ends many prompts; it says nothing about the question. */
const ANSWER_FORMAT = /\s*Finish with a line "ANSWER:[\s\S]*$/;

/**
 * The start of a prompt, on one line, without its closing answer-format instruction, cut at a word
 * boundary with an ellipsis when it is longer than `max`. Only ever the prompt: a question's
 * reference answer is never shown.
 */
export function promptExcerpt(prompt: string, max = EXCERPT_MAX): string {
  const flat = prompt.replace(ANSWER_FORMAT, '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  const head = space >= max * 0.6 ? cut.slice(0, space) : flat.slice(0, max);
  return `${head.replace(/[\s,;:.(–-]+$/, '')}…`;
}

/** One failed answer a visitor can point at: its slot in the line, a short human name, and where it leads. */
export interface RecordTarget {
  itemId: string;
  /** 0-based slot in suite order. */
  index: number;
  /** Dip depth as the failed share of valid repeats, 0..1. */
  failed: number;
  /** Category and position within it, e.g. "Math, question 12". */
  title: string;
  /** The start of the prompt, e.g. "Compute 47 + 38 × 2. Finish with a line…". */
  excerpt: string;
  /** `${title}: ${excerpt}` */
  name: string;
  href: string;
}

type NamedItem = Pick<SuiteItem, 'id' | 'category' | 'prompt'>;

/**
 * The failed answers of one record, in suite order. API errors (null) are gaps, never targets. The
 * outcomes must line up with `items` one to one; a record of another length has no targets, since
 * its slots could not be named.
 */
export function recordTargets(
  outcomes: readonly ItemOutcome[],
  items: readonly NamedItem[],
  itemHref: (itemId: string) => string,
): RecordTarget[] {
  if (outcomes.length !== items.length) return [];
  const seen = new Map<string, number>();
  const targets: RecordTarget[] = [];
  items.forEach((item, index) => {
    const position = (seen.get(item.category) ?? 0) + 1;
    seen.set(item.category, position);
    const o = outcomes[index];
    if (o === null || !(o > 0)) return;
    const title = `${CATEGORIES[item.category].label}, question ${position}`;
    const excerpt = promptExcerpt(item.prompt);
    targets.push({ itemId: item.id, index, failed: Math.min(1, o), title, excerpt, name: `${title}: ${excerpt}`, href: itemHref(item.id) });
  });
  return targets;
}

export interface RecordLineProps {
  /** One entry per suite item in suite order (CORE_SUITE.items). null = the model has no completed run. */
  outcomes: readonly ItemOutcome[] | null;
  /** A behaviour change was detected on this record's day. */
  changed?: boolean;
  /** Accessible name, built by the caller (see the comment at the top of this file). */
  label: string;
  /** Text shown when outcomes is null. Default "No reading yet"; pass "First run in progress" while today's run is running. */
  pendingLabel?: string;
  /**
   * Home page only: the row's 0-based position, which turns on the one-time left-to-right reveal
   * (rows 30ms apart, capped at 12 rows). Omit everywhere else.
   */
  reveal?: number;
  /**
   * Where a failed question leads. When given, each failed answer gets a link over its dip, named for
   * the question, with a dark tooltip on hover; the links sit above a row's stretched link and stay out
   * of the tab order (the model page carries the keyboard version). Omit for a plain line.
   */
  itemHref?: (itemId: string) => string;
}

function PendingRecord({ pendingLabel }: { pendingLabel: string }) {
  const width = CORE_SUITE.items.length * RECORD_SLOT;
  return (
    <span className={styles.record}>
      <span className={styles.pendingText}>{pendingLabel}</span>
      <svg className={styles.svg} viewBox={`0 0 ${width} 28`} preserveAspectRatio="none" aria-hidden="true">
        <path className={styles.guides} d={SUITE_GUIDES} />
        <path className={styles.dotted} d={`M0 ${RECORD_BASE}H${width}`} />
      </svg>
    </span>
  );
}

/** The drawn record (line, guides, change mark) with an optional layer of targets over it. */
function DrawnRecord({
  outcomes,
  changed,
  label,
  reveal,
  children,
}: {
  outcomes: readonly ItemOutcome[];
  changed: boolean;
  label: string;
  reveal?: number;
  children?: ReactNode;
}) {
  const width = outcomes.length * RECORD_SLOT;
  const guides = outcomes.length === CORE_SUITE.items.length ? SUITE_GUIDES : '';
  const revealing = reveal !== undefined;
  const style = revealing ? ({ '--reveal-index': Math.min(Math.max(0, reveal), 11) } as CSSProperties) : undefined;

  return (
    <span className={styles.record} data-reveal={revealing ? '' : undefined} style={style}>
      <svg className={styles.svg} viewBox={`0 0 ${width} 28`} preserveAspectRatio="none" role="img" aria-label={label}>
        {guides ? <path className={styles.guides} d={guides} /> : null}
        {revealing ? <path className={styles.underlay} d={`M0 ${RECORD_BASE}H${width}`} /> : null}
        <path className={styles.line} d={buildRecordPath(outcomes)} />
      </svg>
      {changed ? (
        <svg className={styles.change} viewBox="0 0 8 28" aria-hidden="true">
          <path d="M4 3V28" />
          <circle cx={4} cy={3} r={3} />
        </svg>
      ) : null}
      {children}
    </span>
  );
}

export function RecordLine({ outcomes, changed = false, label, pendingLabel = 'No reading yet', reveal, itemHref }: RecordLineProps) {
  if (outcomes === null) return <PendingRecord pendingLabel={pendingLabel} />;
  const targets = itemHref ? recordTargets(outcomes, CORE_SUITE.items, itemHref) : [];
  return (
    <DrawnRecord outcomes={outcomes} changed={changed} label={label} reveal={reveal}>
      {targets.length > 0 ? (
        <span className={styles.targets}>
          {targets.map((t) => (
            <a
              key={t.itemId}
              href={t.href}
              className={styles.target}
              style={slotStyle(t.index, outcomes.length)}
              tabIndex={-1}
              aria-label={`Answer failed: ${t.name}`}
            >
              {/* Shown on hover; the link's own name carries the same words for assistive tech. */}
              <span className={`${styles.tip} ${styles.rowTip}`} aria-hidden="true">
                <span className={styles.tipTitle}>{t.title}</span>
                <span>{t.excerpt}</span>
                <span className={styles.tipHint}>Click to open it on the model page</span>
              </span>
            </a>
          ))}
        </span>
      ) : null}
    </DrawnRecord>
  );
}

/**
 * The model page's full-width record: the same server-drawn line, with every failed answer operable.
 * Pointing at a dip names its question; from the keyboard the line is one tab stop and the arrow keys
 * move between failed answers; Enter or a click follows `itemHref` (the question's row on the page).
 * A record with no reading, or no failed answer, has no targets.
 */
export function RecordLineExplorer({
  itemHref,
  ...props
}: Omit<RecordLineProps, 'reveal' | 'itemHref'> & { itemHref: (itemId: string) => string }) {
  const { outcomes, changed = false, label, pendingLabel = 'No reading yet' } = props;
  if (outcomes === null) return <PendingRecord pendingLabel={pendingLabel} />;
  const targets = recordTargets(outcomes, CORE_SUITE.items, itemHref);
  return (
    <DrawnRecord outcomes={outcomes} changed={changed} label={label}>
      {targets.length > 0 ? <RecordExplorer targets={targets} count={outcomes.length} /> : null}
    </DrawnRecord>
  );
}

/**
 * The record column's header: category labels at lg+, "Question 1" … n below. Decorative
 * (aria-hidden): put a visually hidden column name beside it in the same <th>.
 */
/** `always` keeps the scale on phones too, for a line that spans the page (table rows stack there and hide it). */
export function RecordScale({
  categories,
  always = false,
}: {
  categories: Array<{ label: string; count: number }>;
  always?: boolean;
}) {
  const n = categories.reduce((sum, c) => sum + c.count, 0);
  const placed = categories.map((c, i) => {
    const at = categories.slice(0, i).reduce((sum, prev) => sum + prev.count, 0);
    return { label: c.label, left: n > 0 ? (at / n) * 100 : 0, width: n > 0 ? (c.count / n) * 100 : 0 };
  });
  return (
    <span className={styles.scale} data-always={always ? '' : undefined} aria-hidden="true">
      <span className={styles.categories}>
        {placed.map((c) => (
          <span
            key={c.label}
            className={styles.category}
            style={{ left: `${c.left.toFixed(3)}%`, width: `${c.width.toFixed(3)}%` }}
          >
            <span className={styles.categoryText}>{c.label}</span>
          </span>
        ))}
      </span>
      <span className={styles.ends}>
        <span>Question 1</span>
        <span>{n}</span>
      </span>
    </span>
  );
}

/** The marks the record key explains, in the order it lists them. */
export const RECORD_KEY_MARKS = ['passed', 'failed', 'error', 'change', 'pending'] as const;
export type RecordKeyMark = (typeof RECORD_KEY_MARKS)[number];

const KEY_ITEMS: Record<RecordKeyMark, { text: string; icon: ReactNode }> = {
  passed: { text: 'Answer passed', icon: <path className={styles.keyLine} d="M0 5H28" /> },
  failed: { text: 'Answer failed', icon: <path className={styles.keyLine} d="M0 5H12l2 9 2-9H28" /> },
  error: { text: 'API error, not scored', icon: <path className={styles.keyLine} d="M0 5H10M18 5H28" /> },
  change: {
    text: 'Detected change',
    icon: (
      <>
        <path className={styles.keyLine} d="M0 6H28" />
        <path className={styles.keyStem} d="M14 3V16" />
        <circle className={styles.keyCap} cx="14" cy="3" r="3" />
      </>
    ),
  },
  pending: { text: 'No reading yet', icon: <path className={styles.keyDotted} d="M2 5H28" /> },
};

/**
 * How to read the record line. Once per table: beside the table heading at lg+, under it below.
 * `marks`: the marks the table actually shows. Where room is short, on phones (below sm), the key then
 * lists only those; from sm up it always lists every mark. Default: every mark.
 */
export function RecordKey({ marks }: { marks?: readonly RecordKeyMark[] }) {
  return (
    <ul className={styles.key} role="list" aria-label="How to read the record line">
      {RECORD_KEY_MARKS.map((mark) => (
        <li key={mark} data-mark={mark} data-absent={marks && !marks.includes(mark) ? '' : undefined}>
          <svg className={styles.keyIcon} width="28" height="16" viewBox="0 0 28 16" aria-hidden="true">
            {KEY_ITEMS[mark].icon}
          </svg>
          {KEY_ITEMS[mark].text}
        </li>
      ))}
    </ul>
  );
}
