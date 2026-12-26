/** Words for a monitor's settings, shared by the list, the monitor page and the form. Client-safe. */
export type Schedule = 'hourly' | 'daily' | 'manual';
export type Sensitivity = 'low' | 'medium' | 'high';

export const SCHEDULE_LABELS: Record<Schedule, string> = {
  hourly: 'Every hour',
  daily: 'Once a day',
  manual: 'Only when you press Run now',
};

export const RUNS_PER_DAY: Record<Schedule, number> = { hourly: 24, daily: 1, manual: 0 };

export const SENSITIVITY_LABELS: Record<Sensitivity, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** "about 2 false alarms per 1,000 runs", from the configured budget, which may be under one: it is never rounded. */
export const falseAlarmRate = (perThousand: number) => `about ${perThousand} ${perThousand === 1 ? 'false alarm' : 'false alarms'} per 1,000 runs`;
