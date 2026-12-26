import { describe, expect, it } from 'vitest';
import { monitorSensitivity } from '@/config/monitoring';
import { falseAlarmRate } from './monitor-labels';

describe('falseAlarmRate', () => {
  it('states a budget under one as it is, not rounded', () => {
    expect(falseAlarmRate(0.5)).toBe('about 0.5 false alarms per 1,000 runs');
  });

  it('uses the singular for exactly one', () => {
    expect(falseAlarmRate(1)).toBe('about 1 false alarm per 1,000 runs');
    expect(falseAlarmRate(2)).toBe('about 2 false alarms per 1,000 runs');
  });

  it('says the configured number for every sensitivity', () => {
    for (const perThousand of Object.values(monitorSensitivity)) {
      expect(falseAlarmRate(perThousand)).toContain(`about ${perThousand} false alarm`);
    }
  });
});
