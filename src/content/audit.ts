/**
 * The detector's simulation audit, written by `pnpm audit:detector` (scripts/audit-detector.ts) to
 * src/core/stats/audit-report.json. Typed here so the methodology page renders the file as it is;
 * every field the page reads is optional so a regenerated report with fewer sections still renders.
 */
import raw from '@/core/stats/audit-report.json';

export interface Ratio {
  observed: number;
  allowedByBudget: number;
  ratio: number;
  ratio95: [number, number];
}

export interface NullAuditRow {
  profile: string;
  description: string;
  thresholds: { h: number; anomalyZ: number; k: number; arl0Target: number };
  streams: number;
  periodsPerStream: number;
  monitoredPeriods: number;
  streamYears: number;
  shiftAlarms: Ratio;
  anomalies: Ratio;
  /** Share of monitored periods spent watching (an arm at or above half the threshold), when the baseline is held. */
  watchingShare?: number;
}

export interface LadderRow {
  profile: string;
  h: number;
  nominalArl0: number;
  monitoredPeriods: number;
  alarms: number;
  observedArl0: number;
  observedOverNominal: number;
  observedOverNominal95: [number, number];
}

export interface PowerRow {
  /** Periods the stream had run (its baseline forming) before the change began. */
  startsAfter?: number;
  size: number;
  replicates: number;
  detectionProbability: number;
  delay: { p10: number | null; median: number | null; p90: number | null; mean: number | null; theory: number | null };
  onset: { exact: number; withinOne: number; withinThree: number; medianError: number | null };
  falseAlarmsBeforeChange: number;
}

export interface PowerProfile {
  profile: string;
  unit: string;
  thresholds: { h: number; anomalyZ: number };
  sePerPeriod: number | null;
  followUpPeriods: number;
  rows: PowerRow[];
}

export interface OneDayRow {
  size: number;
  replicates: number;
  anomalyFlaggedThatDay: number;
  sustainedShiftRaisedWithin30Days: number;
}

export interface CoverageRow {
  suite: string;
  trialsPerItem: number;
  trueMean: number;
  trueDelta: number;
  replicates: number;
  suiteRateCoverage: number;
  rateDifferenceCoverage: number;
  rateDifferenceMeanWidth: number;
}

export interface CusumCheckRow {
  h: number;
  k: number;
  capped: boolean;
  runs: number;
  simulatedArl0: number;
  siegmundArl0: number;
}

export interface AuditReport {
  generatedAt: string;
  seed: number;
  /** 1 for the full audit; below 1 when run with a fraction of the replicates. */
  scale: number;
  nullAudit?: NullAuditRow[];
  thresholdLadder?: LadderRow[];
  power?: Record<string, PowerProfile | OneDayRow[]>;
  coverage?: CoverageRow[];
  cusumCheck?: CusumCheckRow[];
}

export const AUDIT: AuditReport = raw as unknown as AuditReport;

export const powerProfile = (name: string): PowerProfile | null => {
  const p = AUDIT.power?.[name];
  return p && !Array.isArray(p) ? p : null;
};

/** Rows of a power profile measured on the most mature baseline in the report. */
export const matureRows = (p: PowerProfile): PowerRow[] => {
  const ages = p.rows.map((r) => r.startsAfter ?? 0);
  const oldest = Math.max(...ages);
  return p.rows.filter((r) => (r.startsAfter ?? 0) === oldest);
};

export const oneDayRows = (key: 'oneDayDrop' | 'oneDayDropMonitor' = 'oneDayDrop'): OneDayRow[] => {
  const p = AUDIT.power?.[key];
  return Array.isArray(p) ? p : [];
};

/** Plain names for the simulated profiles. */
export const PROFILE_NAMES: Record<string, string> = {
  public: 'Public suite',
  ceiling: 'Near-ceiling suite',
  overdispersed: 'Public suite, extra day-to-day variation',
  overdispersedStrong: 'Public suite, strong day-to-day variation',
  monitor: 'Small private monitor',
  monitorOverdispersed: 'Small private monitor, extra run-to-run variation',
  scalarNormal: 'Speed or length, normal noise',
  scalarLognormal: 'Speed or length, skewed noise',
  scalarT5: 'Speed or length, heavy-tailed noise',
};
