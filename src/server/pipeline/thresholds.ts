import { detectConfig } from '@/config/monitoring';
import { thresholdsForBudget } from '@/core/stats/cusum';
import type { DetectOptions } from '@/core/stats/detector';

/** Detector settings for the public streams, so the methodology page can print the real numbers. */
export function publicThresholds() {
  const { k, falseAlarmsPerYear, streamBudget, watchShare, minBaselineRate, minBaselineScalar, maxBaseline } = detectConfig;
  const { h, anomalyZ } = thresholdsForBudget({ streams: streamBudget, periodsPerYear: 365, falseAlarmsPerYear, k });
  return { k, h, anomalyZ, watchShare, minBaselineRate, minBaselineScalar, maxBaseline, streamBudget, falseAlarmsPerYear };
}

export function detectOptions(kind: 'rate' | 'scalar'): DetectOptions {
  const t = publicThresholds();
  return {
    k: t.k,
    h: t.h,
    anomalyZ: t.anomalyZ,
    watchShare: t.watchShare,
    minBaseline: kind === 'rate' ? t.minBaselineRate : t.minBaselineScalar,
    maxBaseline: t.maxBaseline,
  };
}
