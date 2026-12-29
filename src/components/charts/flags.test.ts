import { describe, expect, it } from 'vitest';
import { flagSide } from './flags';

describe('flagSide', () => {
  it('opens a lone flag to the right, and to the left in the last part of the plot', () => {
    expect(flagSide(0.1, [0.1])).toBe('right');
    expect(flagSide(0.6, [0.6])).toBe('right');
    expect(flagSide(0.93, [0.93])).toBe('left');
  });

  it('turns a flag away from a near one on its right, when there is room on the left', () => {
    // A re-point at 60% of the width with a shift flagged at 93%, whose words open to the left.
    expect(flagSide(0.6, [0.6, 0.93])).toBe('left');
    expect(flagSide(0.93, [0.6, 0.93])).toBe('left');
    expect(flagSide(0.1, [0.1, 0.4])).toBe('right');
    expect(flagSide(0.35, [0.35, 0.93])).toBe('right');
  });
});
