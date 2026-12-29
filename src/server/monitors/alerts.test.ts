import { describe, expect, it } from 'vitest';
import { slackBody, webhookBody } from '@/server/alerts/deliver';
import { alertFor, type ChangeDetail } from './alerts';

const monitor = { id: 'm', name: 'Overview answers', provider: 'openai', apiModel: 'gpt-test' };

const change = (kind: 'shift' | 'anomaly', before: number, after: number, detail: Partial<ChangeDetail> = {}) => ({
  id: 'e1',
  monitorId: 'm',
  runId: 'r',
  kind,
  direction: after < before ? ('down' as const) : ('up' as const),
  before,
  after,
  delta: after - before,
  ciLow: after - before - 0.176,
  ciHigh: after - before + 0.193,
  pValue: 0.00014,
  detail: { z: -4, nBefore: 80, nAfter: 40, onsetRunId: 'r', onsetAt: 0, runsAfter: 4, movers: [], ...detail } satisfies ChangeDetail,
  createdAt: new Date(0),
});
const fact = (alert: ReturnType<typeof alertFor>, label: string) => alert.facts.find((f) => f.label === label)?.value;

describe('the numbers in an alert', () => {
  it('shows rates to one decimal and the change as their difference, so a reader’s subtraction agrees', () => {
    const alert = alertFor(change('shift', 0.975, 0.5), monitor);
    expect(alert.title).toBe('Pass rate fell from 97.5% to 50.0% on "Overview answers"');
    expect(fact(alert, 'Before')).toBe('97.5% (80 samples)');
    expect(fact(alert, 'After')).toBe('50.0% (40 samples)');
    expect(fact(alert, 'Change')).toBe('−47.5 points (95% interval −65.1 to −28.2)');
  });

  it('takes the difference of the shown rates where rounding would otherwise disagree by a tenth', () => {
    const alert = alertFor(change('shift', 2 / 3, 1 / 3), monitor);
    expect(alert.title).toContain('from 66.7% to 33.3%');
    expect(fact(alert, 'Change')).toMatch(/^−33\.4 points /);
    expect(fact(alertFor(change('shift', 1 / 3, 2 / 3), monitor), 'Change')).toMatch(/^\+33\.4 points /);
  });

  it('uses the same figures for a one-run anomaly, and the singular for one sample', () => {
    const alert = alertFor(change('anomaly', 0.975, 0.5, { nAfter: 1 }), monitor);
    expect(alert.title).toBe('One run of "Overview answers" scored 50.0%, against a usual 97.5%');
    expect(fact(alert, 'Usual')).toBe('97.5% (80 samples)');
    expect(fact(alert, 'This run')).toBe('50.0% (1 sample)');
  });

  it('carries them to the webhook and Slack, without changing the webhook’s fields', () => {
    const alert = alertFor(change('shift', 0.975, 0.5), monitor);
    const body = webhookBody(alert, 'e1', new Date(0));
    expect(Object.keys(body)).toEqual(['type', 'eventId', 'title', 'summary', 'facts', 'url', 'sentAt']);
    expect(body.facts.every((f) => typeof f.label === 'string' && typeof f.value === 'string')).toBe(true);
    for (const text of [JSON.stringify(body), JSON.stringify(slackBody(alert))]) {
      expect(text).toContain('from 97.5% to 50.0%');
      expect(text).toContain('−47.5 points');
    }
  });
});
