import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { site } from '@/config/site';
import { notifyOps } from './notify';

const HOOK = 'https://hooks.example.com/services/secret-path';

beforeEach(() => {
  vi.stubEnv('OPS_WEBHOOK_URL', HOOK);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const accepting = () => vi.fn<typeof fetch>(async () => new Response('ok'));
const sentText = (fetchImpl: ReturnType<typeof accepting>) => JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).text as string;

describe('notifyOps', () => {
  test('does nothing without OPS_WEBHOOK_URL', async () => {
    vi.stubEnv('OPS_WEBHOOK_URL', '');
    const fetchImpl = accepting();
    await notifyOps('hello', fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('posts {"text"} as JSON with a time limit, and names the site it comes from', async () => {
    const fetchImpl = accepting();
    await notifyOps('server error in /models', fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(HOOK);
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(JSON.parse(String(init?.body))).toEqual({ text: `Noisefloor (${new URL(site.url).host}): server error in /models` });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test.each(['<!channel> look', '<@U012AB3CD> look', '<!subteam^S1>', '<https://evil.example|your invoice>', '@channel @here'])(
    'nothing in "%s" can mention anyone or label a link',
    async (text) => {
      const fetchImpl = accepting();
      await notifyOps(text, fetchImpl);
      expect(sentText(fetchImpl)).not.toMatch(/[<>@]/);
    },
  );

  test('caps the length', async () => {
    const fetchImpl = accepting();
    await notifyOps('x'.repeat(5000), fetchImpl);
    expect(sentText(fetchImpl)).toHaveLength(600);
  });

  test.each([
    ['a refusal', async () => new Response('no', { status: 404 })],
    ['a network error', async () => Promise.reject(new TypeError(`fetch failed: ${HOOK}`))],
  ])('%s is logged without the URL, never thrown', async (_, fetchImpl) => {
    await expect(notifyOps('hello', fetchImpl)).resolves.toBeUndefined();
    const line = vi.mocked(console.warn).mock.calls[0][0] as string;
    expect(JSON.parse(line)).toMatchObject({ level: 'warn', event: 'ops_notification_failed' });
    expect(line).not.toContain('secret-path');
  });
});
