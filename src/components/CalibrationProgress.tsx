import { Meter } from './Meter';

export interface CalibrationProgressProps {
  /** Days (or runs) measured so far. */
  done: number;
  /** Days (or runs) the detector needs before it can flag a change: detectConfig.minBaselineRate. Never hard-code. */
  total: number;
  /** day: public models ("Day 1 of 7"; the first tracked day reads Day 1). run: monitors ("Run 3 of 7"). */
  unit?: 'day' | 'run';
}

/**
 * How far the detector is through calibration: one segment per day or run, then "Day 3 of 7". An inline
 * element, so it can sit inside a sentence or a page-header signal.
 */
export function CalibrationProgress({ done, total, unit = 'day' }: CalibrationProgressProps) {
  const steps = Math.max(1, Math.round(total));
  const filled = Math.min(steps, Math.max(0, Math.round(done)));
  // A day counts from 1: on the first tracked day nothing is measured yet, and it still reads "Day 1 of 7".
  const shown = unit === 'day' ? Math.max(1, filled) : filled;
  return unit === 'day' ? (
    <Meter value={filled} max={steps}>
      Day {shown} of {steps}
    </Meter>
  ) : (
    <Meter value={filled} max={steps} label={`${shown} of ${steps} calibration runs finished`}>
      Run {shown} of {steps}
    </Meter>
  );
}
