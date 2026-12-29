/**
 * Which side of its line a change flag's words go. `at` and `all` are positions across the plot, 0 to 1.
 * Past 60% of the width the words go left, so they stay inside the plot. Elsewhere they go right, unless
 * a flag further right is near enough to be run into and there is room on the left.
 */
export function flagSide(at: number, all: readonly number[]): 'left' | 'right' {
  if (at > 0.6) return 'left';
  return at > 0.3 && all.some((other) => other > at && other - at < 0.4) ? 'left' : 'right';
}
