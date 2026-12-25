/**
 * Normal and Student-t distribution functions, accurate far into the tails because the
 * detector converts very small exact tail probabilities into normal scores.
 */

const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

/** Standard normal density. */
const normalPdf = (x: number) => Math.exp(-0.5 * x * x - LOG_SQRT_2PI);

/**
 * Standard normal CDF. Taylor series inside |x| ≤ 3 (Marsaglia 2004, "Evaluating the Normal
 * Distribution", J. Stat. Softw. 11(4)); Laplace's continued fraction for the Mills ratio
 * outside it, which keeps full relative precision in the far tail.
 */
export function normalCdf(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  if (Math.abs(x) > 3) {
    const a = Math.abs(x);
    let f = a;
    for (let n = 120; n >= 1; n--) f = a + n / f;
    const tail = normalPdf(a) / f;
    return x > 0 ? 1 - tail : tail;
  }
  let sum = x;
  let term = x;
  const x2 = x * x;
  for (let i = 3; sum + term !== sum; i += 2) {
    term *= x2 / i;
    sum += term;
  }
  return 0.5 + sum * normalPdf(x);
}

/** Upper tail P(Z > x), computed without cancellation for large x. */
export const normalUpper = (x: number) => normalCdf(-x);

/**
 * Inverse standard normal CDF. Wichura (1988), Algorithm AS 241 (PPND16), Appl. Statist. 37(3),
 * relative accuracy about 1e-16.
 */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError(`normalQuantile: p must be in (0, 1), got ${p}`);
  const q = p - 0.5;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    return (
      (q *
        (((((((2509.0809287301226727 * r + 33430.575583588128105) * r + 67265.770927008700853) * r +
          45921.953931549871457) *
          r +
          13731.693765509461125) *
          r +
          1971.5909503065514427) *
          r +
          133.14166789178437745) *
          r +
          3.387132872796366608)) /
      (((((((5226.495278852545925 * r + 28729.085735721942674) * r + 39307.89580009271061) * r +
        21213.794301586595867) *
        r +
        5394.1960214247511077) *
        r +
        687.1870074920579083) *
        r +
        42.313330701600911252) *
        r +
        1)
    );
  }
  let r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
  let value: number;
  if (r <= 5) {
    r -= 1.6;
    value =
      (((((((7.7454501427834140764e-4 * r + 0.0227238449892691845833) * r + 0.24178072517745061177) * r +
        1.27045825245236838258) *
        r +
        3.64784832476320460504) *
        r +
        5.7694972214606914055) *
        r +
        4.6303378461565452959) *
        r +
        1.42343711074968357734) /
      (((((((1.05075007164441684324e-9 * r + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r +
        0.14810397642748007459) *
        r +
        0.68976733498510000455) *
        r +
        1.6763848301838038494) *
        r +
        2.05319162663775882187) *
        r +
        1);
  } else {
    r -= 5;
    value =
      (((((((2.01033439929228813265e-7 * r + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r +
        0.026532189526576123093) *
        r +
        0.29656057182850489123) *
        r +
        1.7848265399172913358) *
        r +
        5.4637849111641143699) *
        r +
        6.6579046435011037772) /
      (((((((2.04426310338993978564e-15 * r + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r +
        7.868691311456132591e-4) *
        r +
        0.0148753612908506148525) *
        r +
        0.13692988092273580531) *
        r +
        0.59983220655588793769) *
        r +
        1);
  }
  return q < 0 ? -value : value;
}

/**
 * Normal score of a tail probability: the z with P(Z > z) = upper. Probabilities below the
 * smallest double are clamped there, so the score stays finite (|z| ≤ 38.5).
 */
export const upperToZ = (upper: number) => -normalQuantile(Math.max(upper, Number.MIN_VALUE));

/** Lanczos approximation (g = 7, n = 9) of ln Γ(x) for x ≥ 0.5; relative error about 1e-15. */
function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  const z = x - 1;
  let a = c[0];
  for (let i = 1; i < 9; i++) a += c[i] / (z + i);
  const t = z + 7.5;
  return LOG_SQRT_2PI + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction for the incomplete beta function, modified Lentz (Numerical Recipes §6.4). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 1000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    d = 1 / (Math.abs(d) < tiny ? tiny : d);
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    d = 1 / (Math.abs(d) < tiny ? tiny : d);
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-15) return h;
  }
  throw new Error(`betaContinuedFraction did not converge (x=${x}, a=${a}, b=${b})`);
}

/** Regularised incomplete beta I_x(a, b). */
function betaRegularized(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(x, a, b)) / a
    : 1 - (front * betaContinuedFraction(1 - x, b, a)) / b;
}

/** Upper tail P(T > t) of Student's t with `df` degrees of freedom (df may be fractional). */
export function studentTUpper(t: number, df: number): number {
  const half = 0.5 * betaRegularized(df / (df + t * t), df / 2, 0.5);
  return t >= 0 ? half : 1 - half;
}

/** The t with P(T > t) = upper, for upper in (0, 0.5]. Bisection on the tail, which is monotone. */
export function tUpperQuantile(upper: number, df: number): number {
  if (!(upper > 0 && upper <= 0.5)) throw new RangeError(`tUpperQuantile: upper must be in (0, 0.5], got ${upper}`);
  let hi = 1;
  while (studentTUpper(hi, df) > upper) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) {
    const mid = 0.5 * (lo + hi);
    if (studentTUpper(mid, df) > upper) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Normal score of a Student-t statistic: the z with the same tail probability. This is how an
 * estimate with few degrees of freedom is made comparable with a known-variance z
 * (Hawkins 1987, "Self-starting CUSUM charts for location and scale", The Statistician 36).
 */
export function tToZ(t: number, df: number): number {
  const z = upperToZ(studentTUpper(Math.abs(t), df));
  return t < 0 ? -z : z;
}
