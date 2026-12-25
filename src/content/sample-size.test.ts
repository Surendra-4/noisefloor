import { describe, expect, it } from 'vitest';
import { DETECT_Z, ERROR_BAR_EXAMPLES, ERROR_BARS, EXAMPLES, HIDDEN_DROP, P, pts, seOne, Z95 } from './sample-size';

describe('sample-size arithmetic', () => {
  it('gives the margins and detectable drops the guides quote', () => {
    // 1.96 × √(2 × 0.8 × 0.2 ÷ 50) = 0.157; 2.80 × √(0.32 ÷ n) = 0.224, 0.100 and 0.050.
    expect(EXAMPLES.map((e) => e.n)).toEqual([50, 250, 1000]);
    expect(EXAMPLES[0].margin).toBeCloseTo(0.157, 3);
    expect(EXAMPLES.map((e) => e.detectable)).toEqual([expect.closeTo(0.224, 3), expect.closeTo(0.1, 3), expect.closeTo(0.05, 3)]);
    expect(pts(EXAMPLES[0].margin)).toBe('15.7 points');
    expect(EXAMPLES.map((e) => pts(e.detectable, 0))).toEqual(['22 points', '10 points', '5 points']);
    expect(DETECT_Z).toBeCloseTo(2.8, 1);
  });

  it('keeps the guide table as it was before the constants moved', () => {
    expect(EXAMPLES.map((e) => [pts(e.margin), pts(e.detectable)])).toEqual([
      ['15.7 points', '22.4 points'],
      ['7.0 points', '10.0 points'],
      ['3.5 points', '5.0 points'],
    ]);
  });

  it('gives the error bar on one pass rate', () => {
    // 1.96 × √(0.16 ÷ 100) = 0.078; 1.96 × √(0.16 ÷ 1,000) = 0.025.
    expect(ERROR_BAR_EXAMPLES.small.n).toBe(100);
    expect(ERROR_BAR_EXAMPLES.small.margin).toBeCloseTo(0.078, 3);
    expect(ERROR_BAR_EXAMPLES.large.n).toBe(1000);
    expect(ERROR_BAR_EXAMPLES.large.margin).toBeCloseTo(0.025, 3);
    expect(ERROR_BARS.every((r) => r.margin === Z95 * seOne(r.n, P))).toBe(true);
  });

  it('halves the margin with four times the answers', () => {
    expect(seOne(400) / seOne(100)).toBeCloseTo(0.5, 12);
    expect(EXAMPLES[2].se / EXAMPLES[1].se).toBeCloseTo(0.5, 12);
  });

  it('picks a hidden drop that really is inside the smallest margin', () => {
    expect(HIDDEN_DROP).toBeLessThan(EXAMPLES[0].margin);
  });
});
