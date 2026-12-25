/**
 * Read queries for the public pages. Each returns plain serialisable data shaped by `./read-models`
 * and uses a small, fixed number of SQL round-trips whatever the history length.
 */
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNotNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { categoryMetric, METRIC_KEYS, type MetricKey } from '@/config/metrics';
import { detectConfig, runConfig } from '@/config/monitoring';
import { detectionPower } from '@/core/stats/cusum';
import type { ItemCounts } from '@/core/stats/rates';
import { CATEGORIES } from '@/core/suite/categories';
import { CORE_SUITE } from '@/core/suite';
import type { Day } from '@/core/types';
import { publicThresholds } from '@/server/pipeline/thresholds';
import type { Db } from './client';
import type {
  ChangeDetail,
  ChangeEvidence,
  ChangeKind,
  ChangeSummary,
  DetectionPower,
  ItemOutcome,
  ItemStat,
  MetricPoint,
  ModelDetail,
  ModelStatus,
  ModelSummary,
  SiteSummary,
} from './read-models';
import { RECENT_CHANGE_DAYS } from './read-models';
import { changeEvents, dailyMetrics, models, runs, samples } from './schema';

const TRACE_DAYS = 30;
const ITEM_DAYS = 30;
/** Days of context shown either side of a change. */
const CHANGE_CONTEXT_DAYS = 30;
const POWER_SHIFTS = [0.02, 0.03, 0.05, 0.08, 0.12, 0.2];
const DAY_MS = 86_400_000;

const dayDiff = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const addDays = (day: Day, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

type MetricRow = typeof dailyMetrics.$inferSelect;
type ModelRow = typeof models.$inferSelect;
type EventRow = typeof changeEvents.$inferSelect;

const toPoint = (r: MetricRow): MetricPoint => ({
  day: r.day,
  value: r.value,
  ciLow: r.ciLow,
  ciHigh: r.ciHigh,
  n: r.n,
  baseline: r.baseline,
  z: r.z,
  state: r.state,
  anomaly: r.anomaly,
});

const toChange = (e: EventRow, m: Pick<ModelRow, 'name' | 'vendor' | 'simulated'> & { partOfShift: string | null }): ChangeSummary => ({
  id: e.id,
  modelId: e.modelId,
  modelName: m.name,
  vendor: m.vendor,
  simulated: m.simulated,
  metric: e.metric,
  kind: e.kind,
  direction: e.direction,
  onsetDay: e.onsetDay,
  detectedDay: e.detectedDay,
  before: e.before,
  after: e.after,
  delta: e.delta,
  ciLow: e.ciLow,
  ciHigh: e.ciHigh,
  pValue: e.pValue,
  z: e.z,
  nBefore: e.nBefore,
  nAfter: e.nAfter,
  partOfShift: m.partOfShift,
});

const eventWithModel = {
  event: changeEvents,
  name: models.name,
  vendor: models.vendor,
  simulated: models.simulated,
  // The shift whose onset-to-detected window contains this anomaly's day, so pages can fold the two together.
  partOfShift: sql<string | null>`(select s.id from change_events s where ${changeEvents.kind} = 'anomaly' and s.kind = 'shift'
    and s.model_id = ${changeEvents.modelId} and s.metric = ${changeEvents.metric} and s.suite_version = ${changeEvents.suiteVersion}
    and ${changeEvents.detectedDay} between s.onset_day and s.detected_day order by s.detected_day limit 1)`,
};

/** A behaviour change: a sustained shift in a behaviour metric, or an alias re-point. */
const isBehaviourChange = or(
  eq(changeEvents.kind, 'alias'),
  and(eq(changeEvents.kind, 'shift'), inArray(changeEvents.metric, [...detectConfig.behaviourMetrics])),
);

interface Loaded {
  summary: ModelSummary;
  /** Harness version of the latest completed run; null with no data. */
  version: string | null;
  /** First day of each harness version, oldest first. */
  versionStarts: Day[];
}

async function loadModels(db: Db, modelId?: string): Promise<Loaded[]> {
  const only = (column: SQLiteColumn) => (modelId === undefined ? undefined : eq(column, modelId));
  const ranked = db
    .select({
      ...getTableColumns(dailyMetrics),
      rn: sql<number>`row_number() over (partition by ${dailyMetrics.modelId}, ${dailyMetrics.suiteVersion}, ${dailyMetrics.metric} order by ${dailyMetrics.day} desc)`.as('rn'),
    })
    .from(dailyMetrics)
    .where(and(inArray(dailyMetrics.metric, [...METRIC_KEYS]), only(dailyMetrics.modelId)))
    .as('ranked');
  const latestDay = db
    .select({ modelId: runs.modelId, day: sql<string>`max(${runs.day})`.as('latest_day') })
    .from(runs)
    .where(and(eq(runs.status, 'complete'), only(runs.modelId)))
    .groupBy(runs.modelId)
    .as('latest');

  const [modelRows, versionRows, metricRows, changeRows, servedRows] = await Promise.all([
    db.select().from(models).where(only(models.id)),
    db
      .select({ modelId: runs.modelId, version: runs.suiteVersion, first: sql<string>`min(${runs.day})`, last: sql<string>`max(${runs.day})` })
      .from(runs)
      .where(and(eq(runs.status, 'complete'), only(runs.modelId)))
      .groupBy(runs.modelId, runs.suiteVersion),
    db.select().from(ranked).where(lte(ranked.rn, TRACE_DAYS)),
    db
      .select(eventWithModel)
      .from(changeEvents)
      .innerJoin(models, eq(models.id, changeEvents.modelId))
      .where(and(isBehaviourChange, only(changeEvents.modelId)))
      .orderBy(desc(changeEvents.detectedDay), desc(changeEvents.id)),
    db
      .select({ modelId: samples.modelId, servedModel: samples.servedModel, n: sql<number>`count(*)` })
      .from(samples)
      .innerJoin(latestDay, and(eq(samples.modelId, latestDay.modelId), eq(samples.day, latestDay.day)))
      .where(and(eq(samples.ok, true), isNotNull(samples.servedModel)))
      .groupBy(samples.modelId, samples.servedModel),
  ]);

  return modelRows.map((m): Loaded => {
    const versions = versionRows.filter((v) => v.modelId === m.id).sort((a, b) => (a.first < b.first ? -1 : 1));
    const current = versions.reduce<(typeof versions)[number] | null>((best, v) => (!best || v.last > best.last || (v.last === best.last && v.first > best.first) ? v : best), null);
    const firstDay = versions[0]?.first ?? null;
    const lastDay = versions.reduce<Day | null>((d, v) => (d === null || v.last > d ? v.last : d), null);

    const byMetric = new Map<string, MetricRow[]>();
    for (const row of metricRows) {
      if (row.modelId !== m.id || row.suiteVersion !== current?.version) continue;
      const list = byMetric.get(row.metric);
      if (list) list.push(row);
      else byMetric.set(row.metric, [row]);
    }
    const latest = Object.fromEntries(
      METRIC_KEYS.map((key) => {
        const list = byMetric.get(key) ?? [];
        const newest = list.reduce<MetricRow | null>((a, r) => (!a || r.day > a.day ? r : a), null);
        return [key, newest && toPoint(newest)];
      }),
    ) as Record<MetricKey, MetricPoint | null>;
    // A baseline exists once some day of quality was judged against one: not while every day is calibrating or too thin to score.
    const baselineFormed = (byMetric.get('quality') ?? []).some((r) => r.state !== 'calibrating' && r.state !== 'insufficient');
    const qualityTrace = (byMetric.get('quality') ?? [])
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .map((r) => ({ day: r.day, value: r.value, anomaly: r.anomaly }));

    const last = changeRows.find((c) => c.event.modelId === m.id);
    const lastChange = last ? toChange(last.event, last) : null;
    const daysSinceChange = lastDay === null ? null : dayDiff(lastChange?.detectedDay ?? firstDay!, lastDay);
    const served = servedRows.filter((s) => s.modelId === m.id).reduce<{ servedModel: string | null; n: number } | null>((a, s) => (!a || s.n > a.n ? s : a), null);

    return {
      summary: {
        id: m.id,
        name: m.name,
        vendor: m.vendor,
        provider: m.provider,
        apiModel: m.apiModel,
        pinned: m.pinned,
        simulated: m.simulated,
        active: m.active,
        status: status(lastDay, lastChange, latest, daysSinceChange, baselineFormed),
        daysSinceChange,
        neverChanged: lastDay !== null && !lastChange,
        firstDay,
        lastDay,
        latest,
        qualityTrace,
        lastChange,
        servedModel: served?.servedModel ?? null,
      },
      version: current?.version ?? null,
      versionStarts: versions.map((v) => v.first),
    };
  });
}

/** See `ModelStatus` in ./read-models. */
function status(
  lastDay: Day | null,
  lastChange: ChangeSummary | null,
  latest: Record<MetricKey, MetricPoint | null>,
  daysSinceChange: number | null,
  baselineFormed: boolean,
): ModelStatus {
  if (lastDay === null) return 'no_data';
  if (lastChange && daysSinceChange! < RECENT_CHANGE_DAYS) return 'changed';
  if (detectConfig.behaviourMetrics.some((key) => latest[key]?.state === 'watching')) return 'watching';
  // "No change" needs something to compare against: a model with no formed baseline is still calibrating.
  if (latest.quality?.state === 'calibrating' || !baselineFormed) return 'calibrating';
  return 'stable';
}

const byListOrder = (a: ModelSummary, b: ModelSummary) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name);

/**
 * A model is public while it is tracked, and after it leaves the daily run only if it was ever
 * measured. A configured model that never ran has nothing to show: no list row, page or API entry.
 */
const isPublic = (m: ModelSummary) => m.active || m.lastDay !== null;

/** Every tracked model and every retired one that was measured, active first, then by name. */
export async function listModels(db: Db): Promise<ModelSummary[]> {
  return (await loadModels(db))
    .map((l) => l.summary)
    .filter(isPublic)
    .sort(byListOrder);
}

export async function getSiteSummary(db: Db): Promise<SiteSummary> {
  const [list, [{ total }]] = await Promise.all([
    listModels(db),
    db.select({ total: sql<number>`count(*)` }).from(samples).where(eq(samples.ok, true)),
  ]);
  const changed = list.filter((m) => m.lastChange && m.daysSinceChange !== null).map((m) => m.daysSinceChange!);
  return {
    models: list,
    daysSinceAnyChange: changed.length > 0 ? Math.min(...changed) : null,
    lastRunDay: list.reduce<Day | null>((d, m) => (m.lastDay !== null && (d === null || m.lastDay > d) ? m.lastDay : d), null),
    suite: { version: CORE_SUITE.version, items: CORE_SUITE.items.length, repsPerItem: runConfig.repsPerItem },
    totalSamples: total,
    hasSimulated: list.some((m) => m.simulated),
  };
}

/** One public model (see `isPublic`, the same rule as `listModels`); null for any other id. */
export async function getModelDetail(db: Db, modelId: string): Promise<ModelDetail | null> {
  const [loaded] = await loadModels(db, modelId);
  if (!loaded || !isPublic(loaded.summary)) return null;
  const { summary, version, versionStarts } = loaded;
  const categoryKeys = Object.keys(CATEGORIES).filter((c) => c !== 'refusal');

  const [metricRows, eventRows] = await Promise.all([
    version === null
      ? []
      : db
          .select()
          .from(dailyMetrics)
          .where(and(eq(dailyMetrics.modelId, modelId), eq(dailyMetrics.suiteVersion, version)))
          .orderBy(asc(dailyMetrics.day)),
    db
      .select(eventWithModel)
      .from(changeEvents)
      .innerJoin(models, eq(models.id, changeEvents.modelId))
      .where(eq(changeEvents.modelId, modelId))
      .orderBy(desc(changeEvents.detectedDay), desc(changeEvents.id)),
  ]);

  const byMetric = new Map<string, MetricPoint[]>();
  for (const r of metricRows) {
    const list = byMetric.get(r.metric);
    if (list) list.push(toPoint(r));
    else byMetric.set(r.metric, [toPoint(r)]);
  }
  const series = Object.fromEntries(METRIC_KEYS.map((key) => [key, byMetric.get(key) ?? []])) as Record<MetricKey, MetricPoint[]>;
  const changes = eventRows.map((r) => toChange(r.event, r));

  const quality = series.quality;
  const itemsFrom = quality.length > 0 ? quality[Math.max(0, quality.length - ITEM_DAYS)].day : null;
  const baselineDays = version === null ? [] : powerBaselineDays(quality, version, eventRows);

  const [itemRows, baselineRows] = await Promise.all([
    version === null || itemsFrom === null
      ? []
      : db
          .select({
            itemId: samples.itemId,
            category: samples.category,
            n: sql<number>`count(*)`,
            passes: sql<number>`coalesce(sum(${samples.passed}), 0)`,
            refusals: sql<number>`coalesce(sum(${samples.refused}), 0)`,
          })
          .from(samples)
          .where(and(eq(samples.modelId, modelId), eq(samples.suiteVersion, version), eq(samples.ok, true), gte(samples.day, itemsFrom)))
          .groupBy(samples.itemId, samples.category)
          .orderBy(asc(samples.itemId)),
    version === null || baselineDays.length === 0
      ? []
      : db
          .select({ itemId: samples.itemId, n: sql<number>`count(*)`, k: sql<number>`coalesce(sum(${samples.passed}), 0)` })
          .from(samples)
          .where(and(eq(samples.modelId, modelId), eq(samples.suiteVersion, version), eq(samples.ok, true), ne(samples.category, 'refusal'), inArray(samples.day, baselineDays)))
          .groupBy(samples.itemId),
  ]);

  return {
    summary,
    suiteVersion: version ?? '',
    series,
    categories: categoryKeys.map((category) => ({ category, series: byMetric.get(categoryMetric(category)) ?? [] })),
    changes,
    items: itemRows satisfies ItemStat[],
    power: power(baselineRows, baselineDays.length),
    harnessChanges: versionStarts.slice(1),
  };
}

/**
 * The days behind the quality stream's current baseline: valid, non-anomalous days since the last
 * quality shift (which starts a new baseline), at most `maxBaseline` of them. Empty while calibrating.
 */
function powerBaselineDays(quality: MetricPoint[], version: string, events: Array<{ event: EventRow }>): Day[] {
  const latest = quality.at(-1);
  if (!latest || latest.state === 'calibrating' || !quality.some((p) => p.baseline !== null)) return [];
  const regimeStart = events.find((e) => e.event.suiteVersion === version && e.event.metric === 'quality' && e.event.kind === 'shift')?.event.onsetDay ?? '';
  return quality
    .filter((p) => p.day >= regimeStart && p.state !== 'insufficient' && !p.anomaly)
    .slice(-detectConfig.maxBaseline)
    .map((p) => p.day);
}

function power(rows: Array<{ itemId: string; n: number; k: number }>, days: number): DetectionPower | null {
  if (rows.length === 0 || days === 0) return null;
  const baseline: ItemCounts = Object.fromEntries(rows.map((r) => [r.itemId, { n: r.n, k: r.k }]));
  const trials = rows.reduce((s, r) => s + r.n, 0);
  const { h, k } = publicThresholds();
  const p = detectionPower({ baseline, trialsPerItemPerPeriod: trials / (rows.length * days), h, k, shifts: POWER_SHIFTS });
  return { sePerDay: p.sePerPeriod, delays: p.delays.map((d) => ({ shift: d.shift, expectedDays: d.expectedPeriods })) };
}

/** One model's latest per-question record; see `getLatestItemOutcomes`. */
export interface LatestItemOutcomes {
  /** Day of the run the outcomes come from; null when the model has no complete run. */
  day: Day | null;
  /** One entry per item of `CORE_SUITE`, in suite order; null when the model has no complete run. */
  outcomes: ItemOutcome[] | null;
  /** True while a run later than that one (or the first run) is still in progress. */
  running: boolean;
}

/**
 * Per model, keyed by model id (every model row, retired ones included): the outcome of each suite
 * item in its latest complete run, which is in the harness version `loadModels` treats as current.
 * An outcome is the failed share of the item's valid (`ok`) samples; null when the item has none,
 * so a provider error is never counted as a failure. Items are listed in `CORE_SUITE` order.
 */
export async function getLatestItemOutcomes(db: Db): Promise<Map<string, LatestItemOutcomes>> {
  const latest = db
    .select({
      id: runs.id,
      modelId: runs.modelId,
      day: runs.day,
      startedAt: runs.startedAt,
      rn: sql<number>`row_number() over (partition by ${runs.modelId} order by ${runs.day} desc, ${runs.startedAt} desc)`.as('rn'),
    })
    .from(runs)
    .where(eq(runs.status, 'complete'))
    .as('latest');

  const [modelRows, latestRows, runningRows, itemRows] = await Promise.all([
    db.select({ id: models.id }).from(models),
    db.select({ id: latest.id, modelId: latest.modelId, day: latest.day, startedAt: latest.startedAt }).from(latest).where(eq(latest.rn, 1)),
    db.select({ modelId: runs.modelId, day: runs.day, startedAt: runs.startedAt }).from(runs).where(eq(runs.status, 'running')),
    db
      .select({
        runId: samples.runId,
        itemId: samples.itemId,
        n: sql<number>`count(*)`,
        failed: sql<number>`coalesce(sum(case when ${samples.passed} then 0 else 1 end), 0)`,
      })
      .from(samples)
      .innerJoin(latest, and(eq(samples.runId, latest.id), eq(latest.rn, 1)))
      .where(eq(samples.ok, true))
      .groupBy(samples.runId, samples.itemId),
  ]);

  const byRun = new Map<string, Map<string, number>>();
  for (const r of itemRows) {
    const items = byRun.get(r.runId) ?? new Map<string, number>();
    items.set(r.itemId, r.failed / r.n);
    byRun.set(r.runId, items);
  }
  const later = (a: { day: Day; startedAt: Date }, b: { day: Day; startedAt: Date }) =>
    a.day > b.day || (a.day === b.day && a.startedAt.getTime() > b.startedAt.getTime());

  return new Map(
    modelRows.map(({ id }): [string, LatestItemOutcomes] => {
      const run = latestRows.find((r) => r.modelId === id);
      const running = runningRows.some((r) => r.modelId === id && (!run || later(r, run)));
      if (!run) return [id, { day: null, outcomes: null, running }];
      const items = byRun.get(run.id);
      return [id, { day: run.day, outcomes: CORE_SUITE.items.map((item) => items?.get(item.id) ?? null), running }];
    }),
  );
}

/** When the latest run day's results were recorded; see `getLatestRunTime`. */
export interface LatestRunTime {
  /** The latest day with a complete run: the site summary's `lastRunDay`. */
  day: Day;
  /** When that day's last complete run finished, as an ISO 8601 UTC timestamp; null when none recorded one. */
  finishedAt: string | null;
  /** True while a run of that day is still in progress. */
  running: boolean;
}

/**
 * The latest day with a complete run, when the last complete run of that day finished, and whether
 * a run of that day is still in progress. Failed runs are not results and are ignored. Null before
 * the first complete run.
 */
export async function getLatestRunTime(db: Db): Promise<LatestRunTime | null> {
  const [latest] = await db.select({ day: sql<string | null>`max(${runs.day})` }).from(runs).where(eq(runs.status, 'complete'));
  const day = latest?.day ?? null;
  if (day === null) return null;
  const [row] = await db
    .select({
      finishedAt: sql<number | null>`max(case when ${runs.status} = 'complete' then ${runs.finishedAt} end)`,
      running: sql<number>`coalesce(max(${runs.status} = 'running'), 0)`,
    })
    .from(runs)
    .where(eq(runs.day, day));
  const finished = row?.finishedAt ?? null;
  return { day, finishedAt: finished === null ? null : new Date(finished).toISOString(), running: Boolean(row?.running) };
}

/** Events newest first. */
export async function listChanges(db: Db, options: { limit?: number; modelId?: string; kinds?: ChangeKind[] } = {}): Promise<ChangeSummary[]> {
  const filters: SQL[] = [];
  if (options.modelId !== undefined) filters.push(eq(changeEvents.modelId, options.modelId));
  if (options.kinds !== undefined) filters.push(inArray(changeEvents.kind, options.kinds));
  const query = db
    .select(eventWithModel)
    .from(changeEvents)
    .innerJoin(models, eq(models.id, changeEvents.modelId))
    .where(and(...filters))
    .orderBy(desc(changeEvents.detectedDay), desc(changeEvents.id));
  const rows = options.limit === undefined ? await query : await query.limit(options.limit);
  return rows.map((r) => toChange(r.event, r));
}

export async function getChange(db: Db, id: string): Promise<ChangeDetail | null> {
  const [row] = await db.select(eventWithModel).from(changeEvents).innerJoin(models, eq(models.id, changeEvents.modelId)).where(eq(changeEvents.id, id));
  if (!row) return null;
  const e = row.event;
  const seriesRows = await db
    .select()
    .from(dailyMetrics)
    .where(
      and(
        eq(dailyMetrics.modelId, e.modelId),
        eq(dailyMetrics.suiteVersion, e.suiteVersion),
        eq(dailyMetrics.metric, e.metric),
        gte(dailyMetrics.day, addDays(e.onsetDay, -CHANGE_CONTEXT_DAYS)),
        lte(dailyMetrics.day, addDays(e.detectedDay, CHANGE_CONTEXT_DAYS)),
      ),
    )
    .orderBy(asc(dailyMetrics.day));
  return { ...toChange(e, row), evidence: (e.detail ?? {}) as ChangeEvidence, series: seriesRows.map(toPoint) };
}
