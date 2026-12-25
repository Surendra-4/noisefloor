import { and, eq, notInArray, sql } from 'drizzle-orm';
import { categoryMetric } from '@/config/metrics';
import { detectConfig, runConfig } from '@/config/monitoring';
import { detectStream, type DetectedEvent, type Observation } from '@/core/stats/detector';
import { suiteRate, wilsonInterval, type ItemCounts } from '@/core/stats/rates';
import { CATEGORIES } from '@/core/suite/categories';
import type { Day } from '@/core/types';
import type { Db } from '@/db/client';
import type { ChangeEvidence } from '@/db/read-models';
import { changeEvents, dailyMetrics, runs, samples } from '@/db/schema';
import { detectOptions } from './thresholds';

type MetricRow = typeof dailyMetrics.$inferInsert;
export type EventRow = typeof changeEvents.$inferInsert;

/** Everything one run contributed to one day. */
interface DayData {
  day: Day;
  version: string;
  /** Enough valid samples to compare with other days. */
  valid: boolean;
  calls: number;
  errors: number;
  quality: ItemCounts;
  categories: Record<string, ItemCounts>;
  refusal: ItemCounts;
  ttft: number[];
  tps: number[];
  tokensByItem: Map<string, number[]>;
  cost: number[];
  served: Map<string, number>;
}

type Measured = Exclude<Observation, { kind: 'missing' }>;

interface Stream {
  metric: string;
  kind: Measured['kind'];
  /** What the day measured, valid or not; null when it has nothing to show. */
  observe: (d: DayData) => Measured | null;
}

const QUALITY_CATEGORIES = Object.keys(CATEGORIES).filter((c) => c !== 'refusal');

const rate = (counts: ItemCounts): Measured | null => (Object.keys(counts).length > 0 ? { kind: 'rate', counts } : null);
/** Scalars are detected on a log scale (changes are relative) and stored in natural units. */
const logScalar = (value: number | null, n: number): Measured | null => (value === null ? null : { kind: 'scalar', value: Math.log(value), n });

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const STREAMS: Stream[] = [
  { metric: 'quality', kind: 'rate', observe: (d) => rate(d.quality) },
  ...QUALITY_CATEGORIES.map((c): Stream => ({ metric: categoryMetric(c), kind: 'rate', observe: (d) => rate(d.categories[c] ?? {}) })),
  { metric: 'refusal', kind: 'rate', observe: (d) => rate(d.refusal) },
  { metric: 'ttft', kind: 'scalar', observe: (d) => logScalar(d.ttft.length > 0 ? median(d.ttft) : null, d.ttft.length) },
  { metric: 'tps', kind: 'scalar', observe: (d) => logScalar(d.tps.length > 0 ? median(d.tps) : null, d.tps.length) },
  {
    metric: 'output_tokens',
    kind: 'scalar',
    // Geometric mean over items of each item's median: the per-item median ignores a stray very long
    // response, and weighting items equally keeps a day that lost a few long-answer items to errors
    // comparable with a full one. A 0-token median counts as 1 so the log stays finite.
    observe: (d) => {
      const medians = [...d.tokensByItem.values()].map((t) => Math.max(1, median(t)));
      const n = medians.length === 0 ? 0 : [...d.tokensByItem.values()].reduce((s, t) => s + t.length, 0);
      return medians.length === 0 ? null : { kind: 'scalar', value: medians.reduce((s, m) => s + Math.log(m), 0) / medians.length, n };
    },
  },
];

export interface RebuildResult {
  metricRows: number;
  events: EventRow[];
  /** Ids of events this rebuild created (not present before). */
  created: string[];
}

/**
 * Recomputes every `daily_metrics` row and `change_events` row for a model from its stored samples,
 * in one transaction. Idempotent: event ids are deterministic and an existing event keeps its
 * `createdAt`; events a rebuild no longer produces are removed.
 */
export async function rebuildMetrics(db: Db, modelId: string, now = Date.now()): Promise<RebuildResult> {
  const [runRows, sampleRows, existing] = await Promise.all([
    db.select({ id: runs.id, version: runs.suiteVersion, day: runs.day, planned: runs.plannedSamples }).from(runs).where(eq(runs.modelId, modelId)),
    db
      .select({
        runId: samples.runId,
        itemId: samples.itemId,
        category: samples.category,
        ok: samples.ok,
        passed: samples.passed,
        refused: samples.refused,
        latencyMs: samples.latencyMs,
        ttftMs: samples.ttftMs,
        outputTokens: samples.outputTokens,
        costUsd: samples.costUsd,
        servedModel: samples.servedModel,
      })
      .from(samples)
      .where(eq(samples.modelId, modelId)),
    db.select({ id: changeEvents.id }).from(changeEvents).where(eq(changeEvents.modelId, modelId)),
  ]);

  const byRun = new Map<string, DayData>();
  for (const r of runRows) {
    byRun.set(r.id, { day: r.day, version: r.version, valid: false, calls: 0, errors: 0, quality: {}, categories: {}, refusal: {}, ttft: [], tps: [], tokensByItem: new Map(), cost: [], served: new Map() });
  }
  for (const s of sampleRows) {
    const d = byRun.get(s.runId)!;
    d.calls++;
    if (!s.ok) {
      d.errors++;
      continue;
    }
    if (s.category === 'refusal') {
      bump(d.refusal, s.itemId, s.refused === true);
    } else {
      bump(d.quality, s.itemId, s.passed === true);
      bump((d.categories[s.category] ??= {}), s.itemId, s.passed === true);
    }
    if (s.ttftMs !== null && s.ttftMs > 0) {
      d.ttft.push(s.ttftMs);
      const generationMs = (s.latencyMs ?? 0) - s.ttftMs;
      if (s.outputTokens !== null && s.outputTokens > 0 && generationMs > 0) d.tps.push(s.outputTokens / (generationMs / 1000));
    }
    if (s.outputTokens !== null) {
      const t = d.tokensByItem.get(s.itemId);
      if (t) t.push(s.outputTokens);
      else d.tokensByItem.set(s.itemId, [s.outputTokens]);
    }
    if (s.costUsd !== null) d.cost.push(s.costUsd);
    if (s.servedModel !== null) d.served.set(s.servedModel, (d.served.get(s.servedModel) ?? 0) + 1);
  }
  for (const r of runRows) {
    const d = byRun.get(r.id)!;
    d.valid = d.calls - d.errors >= runConfig.minValidShare * r.planned;
  }

  const days = [...byRun.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const versions = new Map<string, DayData[]>();
  for (const d of days) {
    const list = versions.get(d.version);
    if (list) list.push(d);
    else versions.set(d.version, [d]);
  }

  const rows: MetricRow[] = [];
  const events: EventRow[] = [];
  const slug = modelId.replace('/', '-');
  const addEvent = (e: Omit<EventRow, 'id' | 'modelId' | 'createdAt'>) => {
    let id = `${slug}-${e.metric}-${e.kind}-${e.detectedDay}`;
    // Two harness versions measured on the same day can both flag; keep both ids distinct and stable.
    if (events.some((x) => x.id === id)) id = `${id}-${e.suiteVersion}`;
    events.push({ id, modelId, createdAt: new Date(now), ...e });
  };

  for (const [version, vdays] of versions) {
    const base = { modelId, suiteVersion: version };
    for (const stream of STREAMS) {
      const observed = vdays.map((d) => stream.observe(d));
      const { periods, events: detected } = detectStream(
        vdays.map((d, i) => ({ id: d.day, obs: d.valid && observed[i] ? observed[i] : { kind: 'missing' } })),
        detectOptions(stream.kind),
      );
      const natural = (x: number | null) => (x === null || stream.kind === 'rate' ? x : Math.exp(x));
      periods.forEach((p, i) => {
        const o = observed[i];
        if (p.state !== 'insufficient') {
          rows.push({ ...base, metric: stream.metric, day: p.id, value: natural(p.value)!, ciLow: p.low, ciHigh: p.high, n: p.n, baseline: natural(p.baseline), z: p.z, cusumHi: p.cusumHi, cusumLo: p.cusumLo, state: p.state, anomaly: p.anomaly });
        } else if (o) {
          // Excluded from detection, but still shown so the chart can mark the day.
          const shown = o.kind === 'rate' ? suiteRate(o.counts) : { rate: Math.exp(o.value), low: null, high: null, n: o.n };
          rows.push({ ...base, metric: stream.metric, day: p.id, value: shown.rate, ciLow: shown.low, ciHigh: shown.high, n: shown.n, state: 'insufficient' });
        }
      });
      if (!(detectConfig.alarmedMetrics as readonly string[]).includes(stream.metric)) continue;
      for (const e of detected) addEvent({ suiteVersion: version, metric: stream.metric, ...eventFields(e, stream.kind) });
    }

    for (const d of vdays) {
      const state = d.valid ? 'stable' : 'insufficient';
      if (d.cost.length > 0) {
        rows.push({ ...base, metric: 'cost', day: d.day, value: (d.cost.reduce((s, c) => s + c, 0) / d.cost.length) * 1000, n: d.cost.length, state });
      }
      if (d.calls > 0) {
        const ci = wilsonInterval(d.errors, d.calls);
        rows.push({ ...base, metric: 'error_rate', day: d.day, value: d.errors / d.calls, ciLow: ci.low, ciHigh: ci.high, n: d.calls, state });
      }
    }
  }

  for (const e of aliasEvents(days)) addEvent(e);

  const ids = events.map((e) => e.id);
  const keep = existing.map((e) => e.id);
  const statements = [
    db.delete(dailyMetrics).where(eq(dailyMetrics.modelId, modelId)),
    ...chunk(rows, 500).map((c) => db.insert(dailyMetrics).values(c)),
    db.delete(changeEvents).where(and(eq(changeEvents.modelId, modelId), ids.length > 0 ? notInArray(changeEvents.id, ids) : undefined)),
    ...chunk(events, 200).map((c) =>
      db
        .insert(changeEvents)
        .values(c)
        .onConflictDoUpdate({
          target: changeEvents.id,
          // Everything but createdAt, which records when the event was first published.
          set: Object.fromEntries(
            (['suiteVersion', 'metric', 'kind', 'direction', 'onsetDay', 'detectedDay', 'before', 'after', 'delta', 'ciLow', 'ciHigh', 'pValue', 'z', 'nBefore', 'nAfter', 'detail'] as const).map((col) => [
              col,
              sql.raw(`excluded.${changeEvents[col].name}`),
            ]),
          ),
        }),
    ),
  ];
  await db.batch(statements as [(typeof statements)[number], ...typeof statements]);

  return { metricRows: rows.length, events, created: ids.filter((id) => !keep.includes(id)) };
}

function bump(counts: ItemCounts, itemId: string, event: boolean) {
  const c = (counts[itemId] ??= { n: 0, k: 0 });
  c.n++;
  if (event) c.k++;
}

function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

function eventFields(e: DetectedEvent, kind: Measured['kind']) {
  const shared = { kind: e.kind, direction: e.direction, onsetDay: e.onsetId, detectedDay: e.detectedId, pValue: e.pValue, z: e.z, nBefore: e.nBefore, nAfter: e.nAfter };
  if (kind === 'rate') {
    const detail: ChangeEvidence = { movers: e.movers?.map(({ itemId, before, after, delta }) => ({ itemId, before, after, delta })) };
    return { ...shared, before: e.before, after: e.after, delta: e.delta, ciLow: e.low, ciHigh: e.high, detail: detail as Record<string, unknown> };
  }
  // The detector works in log units, where delta d and its interval [lo, hi] are log ratios. In natural
  // units: before = e^b, after = e^(b+d), delta = after − before = before·(e^d − 1), and the interval is
  // before·(e^lo − 1) .. before·(e^hi − 1), which brackets delta because the map is increasing.
  const before = Math.exp(e.before);
  const change = (logRatio: number) => before * Math.expm1(logRatio);
  return { ...shared, before, after: Math.exp(e.after), delta: change(e.delta), ciLow: change(e.low), ciHigh: change(e.high), detail: null };
}

/**
 * The served-model id the provider reports, compared between consecutive days on which one id clearly
 * dominates. Mixed days (a rollout in progress) are skipped, and the change is dated from the first day
 * after the last day that still clearly served the old id. Fingerprints are not used: they change too
 * often to mean a different model.
 */
function aliasEvents(days: DayData[]): Array<Omit<EventRow, 'id' | 'modelId' | 'createdAt'>> {
  const perDay = new Map<Day, { served: Map<string, number>; version: string }>();
  for (const d of days) {
    const entry = perDay.get(d.day) ?? { served: new Map<string, number>(), version: d.version };
    for (const [id, n] of d.served) entry.served.set(id, (entry.served.get(id) ?? 0) + n);
    entry.version = d.version;
    perDay.set(d.day, entry);
  }
  const ordered = [...perDay.entries()];
  const out: Array<Omit<EventRow, 'id' | 'modelId' | 'createdAt'>> = [];
  let last: { index: number; id: string; n: number } | null = null;
  ordered.forEach(([day, { served, version }], index) => {
    const total = [...served.values()].reduce((s, n) => s + n, 0);
    const [top, n] = [...served.entries()].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]);
    if (total === 0 || n < detectConfig.aliasMajority * total) return;
    if (last && top !== last.id) {
      const detail: ChangeEvidence = { servedBefore: last.id, servedAfter: top };
      out.push({
        suiteVersion: version,
        // An alias event has no metric of its own; it is filed under quality, whose chart shows what the re-point did.
        metric: 'quality',
        kind: 'alias',
        direction: null,
        onsetDay: ordered[last.index + 1][0],
        detectedDay: day,
        nBefore: last.n,
        nAfter: n,
        detail: detail as Record<string, unknown>,
      });
    }
    last = { index, id: top, n };
  });
  return out;
}
