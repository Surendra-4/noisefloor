import { describe, expect, it } from 'vitest';
import { dottedIndices, edgeSafeStyle, isolatedIndices, labelsThatFit, yDomain, zoneLabelStyle } from './domain';

describe('isolatedIndices', () => {
  it('finds points with no defined neighbour', () => {
    expect(isolatedIndices([true])).toEqual([0]);
    expect(isolatedIndices([true, false, true, true, false, true])).toEqual([0, 5]);
    expect(isolatedIndices([false, false])).toEqual([]);
  });
});

describe('yDomain', () => {
  it('keeps at least ten points of span for shares', () => {
    const [lo, hi] = yDomain('share', [0.975]);
    expect(hi - lo).toBeGreaterThanOrEqual(0.1 - 1e-9);
    expect(hi).toBeLessThanOrEqual(1);
  });

  it('puts an all-zero series on the zero line, inside the plot (a free model’s cost)', () => {
    expect(yDomain('usd_per_1k', [0, 0, 0])).toEqual([0, 1]);
    expect(yDomain('usd_per_1k', [0])).toEqual([0, 1]);
    expect(yDomain('tokens', [0, 0])).toEqual([0, 10]);
    expect(yDomain('share', [0, 0])).toEqual([0, 0.1]);
  });

  it('keeps a single value or a flat series inside the domain, with room around it', () => {
    for (const unit of ['usd_per_1k', 'ms', 'tokens', 'tokens_per_s', 'share'] as const) {
      for (const values of [[0.42], [0.42, 0.42, 0.42]]) {
        const [lo, hi] = yDomain(unit, values);
        expect(lo, unit).toBeGreaterThanOrEqual(0);
        expect(lo, unit).toBeLessThan(0.42);
        expect(hi, unit).toBeGreaterThan(0.42);
      }
    }
  });
});

describe('dottedIndices', () => {
  it('dots every defined day of a short series', () => {
    expect(dottedIndices([true, false, true])).toEqual([0, 2]);
  });

  it('dots only isolated days of a long series', () => {
    const long = Array.from({ length: 20 }, (_, i) => i !== 1);
    expect(dottedIndices(long)).toEqual([0]);
  });
});

describe('edgeSafeStyle', () => {
  it('places the label at its point and hands the position to the CSS as --at', () => {
    expect(edgeSafeStyle(0.95)).toEqual({ left: '95%', '--at': 95 });
    expect(edgeSafeStyle(1 / 3)).toEqual({ left: '33.33%', '--at': 33.33 });
  });

  it('keeps the position on the axis', () => {
    expect(edgeSafeStyle(-0.2)).toEqual({ left: '0%', '--at': 0 });
    expect(edgeSafeStyle(1.4)).toEqual({ left: '100%', '--at': 100 });
  });
});

describe('labelsThatFit', () => {
  // Where d3 puts weekly ticks on an 80-day axis: the first is 1.5 days in, so it is pushed in from the edge.
  const weekly = (count: number, days: number, first: number) => Array.from({ length: count }, (_, i) => ({ at: (first + 7 * i) / days, text: '22 Nov' }));
  const weeks = weekly(12, 80, 1.5);
  const shown = (labels: Array<{ at: number; text: string }>, width: number) => labelsThatFit(labels, width).flatMap((on, i) => (on ? [i] : []));

  it('keeps every label an axis has room for', () => {
    // 42rem: about a full-width chart on a 768px tablet.
    expect(shown(weeks, 42)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(shown([0.1, 0.3, 0.5, 0.7, 0.9].map((at) => ({ at, text: '6 Dec' })), 18)).toEqual([0, 1, 2, 3, 4]);
  });

  it('keeps every other label on a half-width chart', () => {
    expect(shown(weeks, 30)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it('drops the first label when only it collides, and thins further on narrower axes', () => {
    expect(shown(weeks, 18)).toEqual([2, 4, 6, 8, 10]);
    expect(shown(weeks, 14)).toEqual([0, 4, 8]);
    expect(shown(weeks, 5.75)).toEqual([2, 10]);
  });

  it('gives a shorter label less room', () => {
    const eight = weekly(8, 52, 0.5).map((l) => ({ ...l, text: '8 Nov' }));
    expect(shown(eight, 14)).toEqual([0, 2, 4, 6]);
    expect(shown(eight.map((l) => ({ ...l, text: '30 September' })), 14)).toHaveLength(2);
  });

  it('only ever thins to every other label or fewer, so the phone rule keeps the spacing even', () => {
    for (const width of [5.75, 14, 18, 23, 30]) {
      expect(shown(weeks, width).every((i) => i % 2 === 0)).toBe(true);
    }
  });
});

describe('zoneLabelStyle', () => {
  it('labels a zone from its left edge', () => {
    expect(zoneLabelStyle(0, 0.5)).toEqual({ left: 'max(4px, calc(0% + 4px))' });
  });

  it('labels a zone that starts late from its right edge, inside the plot', () => {
    expect(zoneLabelStyle(0.85, 1)).toEqual({ right: 'max(4px, calc(0% + 4px))' });
    expect(zoneLabelStyle(0.7, 0.9)).toEqual({ right: 'max(4px, calc(10% + 4px))' });
  });
});
