import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site } from '@/config/site';
import { changeEvents, dailyMetrics, models, runs, samples } from '@/db/schema';
import { createTestDb } from '@/db/testing';
import { formatRunSummary, readRunSummary, sendTelegram, type RunSummary } from './run-summary';

const DAY = '2027-01-02';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('readRunSummary', () => {
  test('counts valid answers, cost, thin models and the changes detected on the day', async () => {
    const db = await createTestDb();
    const model = (id: string) => ({ id, provider: 'mock', apiModel: id, name: id, vendor: 'Test', pinned: false, createdAt: new Date() });
    await db.insert(models).values([model('a/full'), model('b/short')]);
    const run = (id: string, modelId: string, day = DAY) => ({ id, modelId, suiteVersion: 'v1', day, trigger: 'schedule' as const, status: 'complete' as const, plannedSamples: 2, startedAt: new Date() });
    await db.insert(runs).values([run('r1', 'a/full'), run('r2', 'b/short'), run('r0', 'a/full', '2027-01-01')]);
    const sample = (runId: string, modelId: string, itemId: string, ok: boolean, costUsd: number | null, day = DAY) => ({ runId, modelId, suiteVersion: 'v1', day, itemId, category: 'c', rep: 0, ok, passed: ok ? true : null, costUsd, createdAt: new Date() });
    await db.insert(samples).values([
      sample('r1', 'a/full', 'i1', true, 0.25),
      sample('r1', 'a/full', 'i2', true, 0.5),
      sample('r2', 'b/short', 'i1', true, null),
      sample('r2', 'b/short', 'i2', false, null),
      sample('r0', 'a/full', 'i1', true, 9, '2027-01-01'),
    ]);
    await db.insert(dailyMetrics).values({ modelId: 'b/short', suiteVersion: 'v1', metric: 'quality', day: DAY, value: 1, n: 1, state: 'insufficient' });
    await db.insert(changeEvents).values({ id: 'a-full-quality-shift-2027-01-02', modelId: 'a/full', suiteVersion: 'v1', metric: 'quality', kind: 'shift', onsetDay: DAY, detectedDay: DAY, createdAt: new Date() });

    expect(await readRunSummary(db, DAY, 'success')).toEqual({
      day: DAY,
      outcome: 'success',
      models: [
        { modelId: 'a/full', planned: 2, valid: 2 },
        { modelId: 'b/short', planned: 2, valid: 1 },
      ],
      insufficient: ['b/short'],
      events: ['a-full-quality-shift-2027-01-02'],
      costUsd: 0.75,
    });
  });
});

describe('formatRunSummary', () => {
  const base: RunSummary = { day: DAY, outcome: 'success', models: [{ modelId: 'a/full', planned: 144, valid: 144 }], insufficient: [], events: [], costUsd: 2.4577 };

  test('a full day', () => {
    expect(formatRunSummary(base)).toBe(
      [`${site.name}, ${DAY} (UTC day): run success`, 'Valid answers: 144 of 144, 1 models', 'Every model has a full day.', 'Changes flagged today: none', 'API cost today: $2.46', site.url].join('\n'),
    );
  });

  test('names the models that are short, the thin ones and each change page', () => {
    const text = formatRunSummary({ ...base, outcome: 'failure', models: [...base.models, { modelId: 'b/short', planned: 144, valid: 31 }], insufficient: ['b/short'], events: ['x-shift'] });
    expect(text).toContain('run failure');
    expect(text).toContain('Valid answers: 175 of 288, 2 models');
    expect(text).toContain('  b/short: 31 of 144');
    expect(text).not.toContain('a/full:');
    expect(text).toContain('Too few answers for a reading: b/short');
    expect(text).toContain(`Changes flagged today: 1\n  ${site.url}/changes/x-shift`);
  });

  test('says so when the day has no run', () => {
    expect(formatRunSummary({ ...base, models: [], costUsd: 0 })).toContain('No run is stored for this day.');
  });
});

describe('sendTelegram', () => {
  beforeEach(() => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '123:secret');
    vi.stubEnv('TELEGRAM_CHAT_ID', '42');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  test('does nothing unless both settings are present', async () => {
    vi.stubEnv('TELEGRAM_CHAT_ID', '');
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{}'));
    expect(await sendTelegram('hi', fetchImpl)).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('posts the text to the chat', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{}'));
    expect(await sendTelegram('hi', fetchImpl)).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/bot123:secret/sendMessage');
    expect(JSON.parse(String(init?.body))).toEqual({ chat_id: '42', text: 'hi', disable_web_page_preview: true });
  });

  test('a refusal or a network error is a warning without the token, never a throw', async () => {
    const warn = vi.mocked(console.warn);
    expect(await sendTelegram('hi', vi.fn<typeof fetch>(async () => new Response('no', { status: 401 })))).toBe(false);
    expect(await sendTelegram('hi', vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('fetch failed for bot123:secret'))))).toBe(false);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
  });
});
