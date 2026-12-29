import { describe, expect, it } from 'vitest';
import {
  formatChangeSize,
  formatCount,
  formatDay,
  formatDays,
  formatInterval,
  formatMs,
  formatNumber,
  formatPercent,
  formatPlural,
  formatPoints,
  formatTime,
  formatUsd,
  lastDays,
  pluralWord,
  shownDifference,
  trackedDays,
} from './format';
import { formatStamp } from './app/time';

describe('negative numbers print a true minus sign', () => {
  it('formatNumber', () => {
    expect(formatNumber(-5.678, 2)).toBe('−5.68');
    expect(formatNumber(18250)).toBe('18,250');
    expect(formatNumber(-0.001, 2)).toBe('0.00');
  });
  it('signed figures', () => {
    expect(formatPoints(-0.042)).toBe('−4.2 pts');
    expect(formatChangeSize('quality', { before: 0.9, after: 0.86, delta: -0.04, ciLow: -0.06, ciHigh: -0.02 })).toEqual({
      estimate: '−4.0 pts',
      interval: '95% interval −6.0 to −2.0 pts',
      relative: null,
    });
  });
  it('formatCount keeps its dash for missing values', () => {
    expect(formatCount(null)).toBe('–');
    expect(formatCount(1799)).toBe('1,799');
  });
});

describe('formatDay: the one date format', () => {
  it('writes a bare day as "24 Dec 2026", never with "UTC"', () => {
    expect(formatDay('2026-12-24')).toBe('24 Dec 2026');
    expect(formatDay('2026-12-03')).toBe('3 Dec 2026');
    expect(formatDay('2026-12-24', { year: false })).toBe('24 Dec');
    expect(formatDay('2026-12-24', { time: true })).toBe('24 Dec 2026');
  });
  it('writes an instant as its UTC day, with the time when asked', () => {
    const at = Date.UTC(2026, 11, 24, 17, 47, 30);
    expect(formatDay(at)).toBe('24 Dec 2026');
    expect(formatDay(at, { time: true })).toBe('24 Dec 2026, 17:47 UTC');
    expect(formatDay(new Date(at), { time: true })).toBe('24 Dec 2026, 17:47 UTC');
    expect(formatDay('2026-12-24T17:47:30.000Z', { time: true })).toBe('24 Dec 2026, 17:47 UTC');
    expect(formatDay(at, { time: true, year: false })).toBe('24 Dec, 17:47 UTC');
    // Just before midnight in UTC stays on that UTC day.
    expect(formatDay('2026-12-31T23:59:00Z', { time: true })).toBe('31 Dec 2026, 23:59 UTC');
  });
  it('keeps its dash for missing values and returns unreadable strings unchanged', () => {
    expect(formatDay(null)).toBe('–');
    expect(formatDay(undefined)).toBe('–');
    expect(formatDay('')).toBe('–');
    expect(formatDay('not a day')).toBe('not a day');
  });
});

describe('formatTime', () => {
  it('writes the UTC time of day', () => {
    expect(formatTime(Date.UTC(2026, 11, 24, 3, 41))).toBe('03:41 UTC');
    expect(formatTime('2026-12-24T05:12:40.000Z')).toBe('05:12 UTC');
    expect(formatTime(null)).toBe('–');
    expect(formatTime('never')).toBe('–');
  });
});

describe('formatPlural: the one plural helper', () => {
  it('picks the noun by the count and separates thousands', () => {
    expect(formatPlural(1, 'run')).toBe('1 run');
    expect(formatPlural(0, 'run')).toBe('0 runs');
    expect(formatPlural(3, 'run')).toBe('3 runs');
    expect(formatPlural(2, 'reply', 'replies')).toBe('2 replies');
    expect(formatPlural(1200, 'request')).toBe('1,200 requests');
    expect(formatPlural(null, 'run')).toBe('–');
  });
  it('lastDays reads as running text, with no number for one day', () => {
    expect(lastDays(1)).toBe('the last day');
    expect(lastDays(30)).toBe('the last 30 days');
  });

  it('formatDays is the plural helper for days', () => {
    expect(formatDays(1)).toBe('1 day');
    expect(formatDays(12)).toBe('12 days');
    expect(formatDays(null)).toBe('–');
  });
});

describe('formatInterval: the one range format', () => {
  it('writes a share interval with one % at the end', () => {
    expect(formatInterval('quality', 0.354, 0.879)).toBe('35.4–87.9%');
    expect(formatInterval('share', 0.941, 0.995)).toBe('94.1–99.5%');
  });
  it('writes a change interval in the metric unit', () => {
    expect(formatInterval('quality', -0.061, -0.023, { asDelta: true })).toBe('−6.1 to −2.3 pts');
    expect(formatInterval('ttft', 420, 489, { asDelta: true })).toBe('+420 to +489 ms');
  });
  it('keeps both units on a natural-unit interval', () => {
    expect(formatInterval('ttft', 812, 1840)).toBe('812 ms – 1.84 s');
  });
  it('keeps its dash for missing values', () => {
    expect(formatInterval('quality', null, 0.9)).toBe('–');
    expect(formatInterval('share', Number.NaN, 0.9)).toBe('–');
  });
});

describe('units take a space', () => {
  it('times', () => {
    expect(formatMs(18220)).toBe('18.22 s');
    expect(formatMs(812)).toBe('812 ms');
  });
});

describe('shownDifference: a change a reader can check by subtracting', () => {
  it('is the difference of the two shares as they print', () => {
    expect(formatPoints(shownDifference(0.975, 0.5))).toBe('−47.5 pts');
    // 92.857…% and 78.571…% print as 92.9% and 78.6%: 14.3 apart, as is the unrounded difference.
    expect(formatPoints(shownDifference(13 / 14, 11 / 14))).toBe('−14.3 pts');
    // 66.66…% and 33.33…% print as 66.7% and 33.3%: 33.4 apart, not the unrounded 33.3.
    expect(formatPoints(shownDifference(2 / 3, 1 / 3))).toBe('−33.4 pts');
    expect(formatPoints(shownDifference(0.5, 0.5))).toBe('0.0 pts');
  });

  it('agrees with the printed shares for every pair of pass counts', () => {
    const shown = (share: number) => Number(formatPercent(share).replace('%', ''));
    for (let a = 0; a <= 40; a++) {
      for (let b = 0; b <= 37; b++) {
        const points = Number(formatPoints(shownDifference(a / 40, b / 37)).replace(' pts', '').replace('−', '-'));
        expect(points).toBeCloseTo(shown(b / 37) - shown(a / 40), 8);
      }
    }
  });
});

describe('formatStamp', () => {
  it('prints UTC day, month and time', () => {
    expect(formatStamp(1766239500000)).toBe('20 Dec, 14:05 UTC');
    expect(formatStamp(Date.UTC(2026, 0, 3, 4, 7))).toBe('3 Jan, 04:07 UTC');
  });
});

describe('formatUsd', () => {
  it('keeps enough digits for small prices and prints a free model as $0', () => {
    expect(formatUsd(1.234)).toBe('$1.23');
    expect(formatUsd(0.0042)).toBe('$0.0042');
    expect(formatUsd(0)).toBe('$0');
    expect(formatUsd(null)).toBe('–');
  });
});

describe('trackedDays: the one count behind "tracked N days"', () => {
  const tracked = (firstDay: string | null, lastDay: string | null) => trackedDays({ firstDay, lastDay });

  it('counts both ends, so a model first tested today has been tracked for 1 day', () => {
    expect(tracked('2026-12-28', '2026-12-28')).toBe(1);
    expect(tracked('2026-12-27', '2026-12-28')).toBe(2);
  });

  it('counts every calendar day across months and a year end', () => {
    // 22 days of October, 30 of November and 28 of December: one more than the days between the two.
    expect(tracked('2026-10-10', '2026-12-28')).toBe(80);
    expect(tracked('2026-12-31', '2027-01-01')).toBe(2);
  });

  it('has no count before the first run', () => {
    expect(tracked(null, null)).toBeNull();
  });
});

describe('pluralWord: the noun for a number shown on its own', () => {
  it('is singular only for 1', () => {
    expect([0, 1, 2].map((n) => pluralWord(n, 'day'))).toEqual(['days', 'day', 'days']);
    expect(pluralWord(1, 'is', 'are')).toBe('is');
    expect(pluralWord(4, 'is', 'are')).toBe('are');
  });
});
