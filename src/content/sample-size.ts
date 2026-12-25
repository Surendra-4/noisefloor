/**
 * The sample-size arithmetic the guides share: a pass rate of `P`, measured on n answers, or compared
 * between a "before" and an "after" sample of n answers each. One computation, so the guides cannot
 * disagree. Normal approximation, as the guides say ("about").
 */
import { formatNumber as fmt } from '@/components/format';

/** The worked example's pass rate. */
export const P = 0.8;
/** Two-sided 95% quantile of the normal distribution. */
export const Z95 = 1.959964;
/** One-sided 80% quantile: a drop of (Z95 + Z80) standard errors is caught four times in five. */
export const Z80 = 0.841621;
/** Standard errors of the difference a drop must reach to be caught four times in five. */
export const DETECT_Z = Z95 + Z80;

/** Standard error of one pass rate `p` measured on `n` answers. */
export const seOne = (n: number, p = P) => Math.sqrt((p * (1 - p)) / n);

/** Before-and-after comparisons of equal size, at pass rate `P`: the guides' table. */
export const EXAMPLES = [
  { label: '50 prompts, 1 answer each', n: 50 },
  { label: '50 prompts, 5 answers each', n: 250 },
  { label: '50 prompts, 5 answers each, 4 runs', n: 1000 },
].map((e) => {
  const se = Math.sqrt((2 * P * (1 - P)) / e.n);
  return { ...e, se, margin: Z95 * se, detectable: DETECT_Z * se };
});

/** The error bar on a single pass rate `P`, by number of answers: the sample-size guide's first table. */
export const ERROR_BARS = [50, 100, 250, 1000].map((n) => ({ n, se: seOne(n), margin: Z95 * seOne(n) }));

/** The two rows of `ERROR_BARS` the sample-size guide quotes in words. */
export const ERROR_BAR_EXAMPLES = {
  small: ERROR_BARS.find((r) => r.n === 100)!,
  large: ERROR_BARS.find((r) => r.n === 1000)!,
};

/** A drop that the smallest comparison in `EXAMPLES` cannot tell from noise: it sits inside that margin. */
export const HIDDEN_DROP = 0.1;

/** A share as percentage points: 0.1568 → "15.7 points"; `digits` 0 → "16 points". */
export const pts = (x: number, digits = 1) => `${fmt(x * 100, digits)} points`;
