import { describe, expect, it, vi } from 'vitest';
import type { CompletionErr, CompletionOk, CompletionRequest } from '@/core/types';
import { complete, MAX_ATTEMPTS, type CompleteDeps } from './index';
import { baseUrlOf, PROVIDERS, runnerKey } from './registry';

const KEY = 'sk-test-SECRET-123';

const req = (over: Partial<CompletionRequest> = {}): CompletionRequest => ({
  provider: 'openai',
  apiModel: 'gpt-test',
  apiKey: KEY,
  prompt: 'Say hi',
  maxOutputTokens: 256,
  timeoutMs: 5_000,
  ...over,
});

/**
 * Fake fetch plus a fake clock that advances 10 ms each time the stream hands over a chunk. Bodies are cut
 * into small byte chunks so events, lines and multi-byte characters are split across reads.
 */
function harness() {
  let t = 0;
  const calls: { url: string; init: RequestInit }[] = [];
  const responses: (() => Response | Promise<Response>)[] = [];
  const sleep = vi.fn<CompleteDeps['sleep']>(async () => {});
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    const next = responses.shift();
    if (!next) throw new Error('no more fake responses');
    return next();
  }) as typeof globalThis.fetch;
  const deps: Partial<CompleteDeps> = { fetch, sleep, now: () => t };

  const stream = (body: string, opts: { chunk?: number; cutAfter?: number } = {}) => () => {
    const bytes = new TextEncoder().encode(body);
    const size = opts.chunk ?? 7;
    let i = 0;
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(c) {
          t += 10;
          if (opts.cutAfter !== undefined && i >= opts.cutAfter) return c.error(new TypeError('terminated'));
          if (i >= bytes.length) return c.close();
          c.enqueue(bytes.slice(i, i + size));
          i += size;
        },
      }),
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    );
  };
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) => () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  return { deps, calls, responses, sleep, stream, json, body: (i = 0) => JSON.parse(String(calls[i].init.body)) };
}

const sseOf = (...events: (object | string)[]) =>
  events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join('');

const OPENAI_OK = sseOf(
  { id: 'c1', model: 'gpt-test-2026-12-01', system_fingerprint: 'fp_abc', choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }], usage: null },
  { id: 'c1', model: 'gpt-test-2026-12-01', choices: [{ index: 0, delta: { content: 'Héllo' }, finish_reason: null }], usage: null },
  { id: 'c1', model: 'gpt-test-2026-12-01', choices: [{ index: 0, delta: { content: ' wörld' }, finish_reason: 'stop' }], usage: null },
  { id: 'c1', model: 'gpt-test-2026-12-01', choices: [], usage: { prompt_tokens: 12, completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 30 } } },
  '[DONE]',
);

const ANTHROPIC_OK = [
  'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","model":"claude-test-5","usage":{"input_tokens":25,"output_tokens":1}}}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":""}}\n\n',
  'event: ping\ndata: {"type": "ping"}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Hello"}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"!"}}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":15}}\n\n',
  'event: message_stop\ndata: {"type":"message_stop"}\n\n',
].join('');

const GOOGLE_OK = sseOf(
  { candidates: [{ content: { role: 'model', parts: [{ text: 'thinking…', thought: true }] } }], modelVersion: 'gemini-test-001' },
  { candidates: [{ content: { role: 'model', parts: [{ text: 'Hi ' }] } }], modelVersion: 'gemini-test-001' },
  {
    candidates: [{ content: { role: 'model', parts: [{ text: 'there' }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, thoughtsTokenCount: 50, totalTokenCount: 62 },
    modelVersion: 'gemini-test-001',
  },
);

const err = (r: unknown) => (r as CompletionErr).error;

describe('complete: happy path per wire format', () => {
  it('openai-chat: text, usage incl. reasoning, served model, fingerprint, TTFT before end', async () => {
    const h = harness();
    h.responses.push(h.stream(OPENAI_OK));
    const r = (await complete(req(), h.deps)) as CompletionOk;
    expect(r).toMatchObject({ ok: true, text: 'Héllo wörld', finishReason: 'stop', inputTokens: 12, outputTokens: 40, servedModel: 'gpt-test-2026-12-01', fingerprint: 'fp_abc', attempts: 1 });
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.ttftMs!).toBeLessThan(r.latencyMs);
    expect(h.calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect((h.calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect(h.body()).toMatchObject({ stream: true, stream_options: { include_usage: true } });
    expect(h.body()).not.toHaveProperty('temperature');
  });

  it('anthropic-messages: skips thinking deltas, cumulative usage, served model', async () => {
    const h = harness();
    h.responses.push(h.stream(ANTHROPIC_OK, { chunk: 5 }));
    const r = (await complete(req({ provider: 'anthropic', apiModel: 'claude-test-5', system: 'Be brief.' }), h.deps)) as CompletionOk;
    expect(r).toMatchObject({ ok: true, text: 'Hello!', finishReason: 'stop', inputTokens: 25, outputTokens: 15, servedModel: 'claude-test-5', fingerprint: null });
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.ttftMs!).toBeLessThan(r.latencyMs);
    expect(h.calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(h.calls[0].init.headers).toMatchObject({ 'x-api-key': KEY, 'anthropic-version': '2026-10-21' });
    expect(h.body()).toMatchObject({ system: 'Be brief.', messages: [{ role: 'user', content: 'Say hi' }], stream: true });
  });

  it('google-generative: skips thought parts, output = candidates + thoughts, modelVersion', async () => {
    const h = harness();
    h.responses.push(h.stream(GOOGLE_OK, { chunk: 11 }));
    const r = (await complete(req({ provider: 'google', apiModel: 'gemini-test', system: 'Be brief.' }), h.deps)) as CompletionOk;
    expect(r).toMatchObject({ ok: true, text: 'Hi there', finishReason: 'stop', inputTokens: 9, outputTokens: 53, servedModel: 'gemini-test-001' });
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.ttftMs!).toBeLessThan(r.latencyMs);
    expect(h.calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse');
    expect(h.calls[0].init.headers).toMatchObject({ 'x-goog-api-key': KEY });
    expect(h.body()).toMatchObject({ systemInstruction: { parts: [{ text: 'Be brief.' }] }, contents: [{ role: 'user', parts: [{ text: 'Say hi' }] }] });
  });

  it('handles CRLF line endings split across chunks and SSE comment lines', async () => {
    const h = harness();
    h.responses.push(h.stream(`: OPENROUTER PROCESSING\n\n${OPENAI_OK}`.replaceAll('\n', '\r\n'), { chunk: 3 }));
    expect(await complete(req({ provider: 'openrouter' }), h.deps)).toMatchObject({ ok: true, text: 'Héllo wörld' });
  });

  it.each([
    ['openai', OPENAI_OK, 'gpt-test-2026-12-01'],
    ['anthropic', ANTHROPIC_OK, 'claude-test-5'],
    ['google', GOOGLE_OK, 'gemini-test-001'],
  ])('%s: a junk served-model name is cut to one line of at most 300 characters', async (provider, body, name) => {
    const h = harness();
    // `\\n` is an escaped line break inside the event's JSON.
    h.responses.push(h.stream(body.replaceAll(name, `${name}\\n${'x'.repeat(5_000)}`), { chunk: 1_000 }));
    const r = (await complete(req({ provider }), h.deps)) as CompletionOk;
    expect(r.ok).toBe(true);
    expect(r.servedModel).toBe(`${name} ${'x'.repeat(5_000)}`.slice(0, 300));
  });

  it('a served-model name that is not text is dropped, and the answer kept', async () => {
    const h = harness();
    h.responses.push(h.stream(OPENAI_OK.replaceAll('"gpt-test-2026-12-01"', '42')));
    expect(await complete(req(), h.deps)).toMatchObject({ ok: true, text: 'Héllo wörld', servedModel: null, attempts: 1 });
  });

  it('maps refusal, length and blocked-prompt stops', async () => {
    const h = harness();
    h.responses.push(h.stream(ANTHROPIC_OK.replace('"end_turn"', '"refusal"')));
    h.responses.push(h.stream(GOOGLE_OK.replace('"STOP"', '"MAX_TOKENS"')));
    h.responses.push(h.stream(sseOf({ promptFeedback: { blockReason: 'SAFETY' }, usageMetadata: { promptTokenCount: 4 } })));
    expect(await complete(req({ provider: 'anthropic' }), h.deps)).toMatchObject({ ok: true, finishReason: 'content_filter' });
    expect(await complete(req({ provider: 'google' }), h.deps)).toMatchObject({ ok: true, finishReason: 'length' });
    expect(await complete(req({ provider: 'google' }), h.deps)).toMatchObject({ ok: true, finishReason: 'content_filter', text: '', ttftMs: null });
  });
});

describe('complete: request body per provider', () => {
  const capture = async (over: Partial<CompletionRequest>) => {
    const h = harness();
    h.responses.push(() => new Response('{}', { status: 400 }));
    await complete(req({ maxOutputTokens: 777, ...over }), h.deps);
    return h.body();
  };

  it.each(['openai', 'openrouter', 'xai', 'groq', 'ovh', 'cloudflare'])('%s caps output with max_completion_tokens', async (provider) => {
    const body = await capture({ provider });
    expect(body.max_completion_tokens).toBe(777);
    expect(body).not.toHaveProperty('max_tokens');
  });

  it.each(['deepseek', 'mistral', 'together', 'zai', 'kilo', 'anthropic'])('%s caps output with max_tokens', async (provider) => {
    const body = await capture({ provider });
    expect(body.max_tokens).toBe(777);
    expect(body).not.toHaveProperty('max_completion_tokens');
  });

  it('google caps output with generationConfig.maxOutputTokens', async () => {
    expect((await capture({ provider: 'google' })).generationConfig).toEqual({ maxOutputTokens: 777 });
  });

  it('sends no Authorization header to a provider that takes no key', async () => {
    const h = harness();
    h.responses.push(() => new Response('{}', { status: 400 }));
    await complete(req({ provider: 'ovh', apiKey: '' }), h.deps);
    expect(h.calls[0].url).toBe('https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions');
    expect(h.calls[0].init.headers).not.toHaveProperty('authorization');
  });

  it('puts the account id in the URL of a provider that needs one, and skips it when the id is missing', async () => {
    const info = PROVIDERS.cloudflare;
    expect(baseUrlOf(info, { CLOUDFLARE_ACCOUNT_ID: 'acc 1' })).toBe('https://api.cloudflare.com/client/v4/accounts/acc%201/ai/v1');
    expect(runnerKey(info, { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' })).toBe('t');
    expect(runnerKey(info, { CLOUDFLARE_API_TOKEN: 't' })).toBeUndefined();
    expect(runnerKey(PROVIDERS.ovh, {})).toBe('');
    // Kilo answers without a key, and takes one when it is set.
    expect(runnerKey(PROVIDERS.kilo, {})).toBe('');
    expect(runnerKey(PROVIDERS.kilo, { KILO_API_KEY: 'k' })).toBe('k');
    expect(runnerKey(PROVIDERS.zai, {})).toBeUndefined();
  });

  it('sends no stream_options to Mistral, whose schema rejects unknown fields', async () => {
    expect(await capture({ provider: 'mistral' })).not.toHaveProperty('stream_options');
  });

  it('merges extraBody without clobbering nested config', async () => {
    const body = await capture({ provider: 'google', extraBody: { generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } } });
    expect(body.generationConfig).toEqual({ maxOutputTokens: 777, thinkingConfig: { thinkingLevel: 'low' } });
    expect((await capture({ extraBody: { reasoning_effort: 'high' } })).reasoning_effort).toBe('high');
  });
});

describe('complete: errors and retries', () => {
  it('401 is auth, not retried, and never leaks the key', async () => {
    const h = harness();
    h.responses.push(h.json(401, { error: { message: `Incorrect API key provided: ${KEY}`, type: 'invalid_request_error', code: 'invalid_api_key' } }));
    const r = await complete(req(), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: 1 });
    expect(err(r)).toMatchObject({ kind: 'auth', httpStatus: 401, retryable: false });
    expect(err(r).message).not.toContain(KEY);
    expect(err(r).message).toContain('[redacted]');
  });

  it('404 is not_found and 400 is bad_request, neither retried', async () => {
    const h = harness();
    h.responses.push(h.json(404, { error: { message: 'model not found', code: 'model_not_found' } }));
    h.responses.push(h.json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'bad' } }));
    expect(err(await complete(req(), h.deps))).toMatchObject({ kind: 'not_found', retryable: false });
    expect(err(await complete(req({ provider: 'anthropic' }), h.deps))).toMatchObject({ kind: 'bad_request', httpStatus: 400, retryable: false });
    expect(h.sleep).not.toHaveBeenCalled();
  });

  it('429 honours Retry-After, then succeeds', async () => {
    const h = harness();
    h.responses.push(h.json(429, { error: { message: 'slow down', type: 'rate_limit_error', code: 'slow_down' } }, { 'retry-after': '2' }));
    h.responses.push(h.stream(OPENAI_OK));
    expect(await complete(req(), h.deps)).toMatchObject({ ok: true, attempts: 2 });
    expect(h.sleep).toHaveBeenCalledWith(2000, undefined);
  });

  it('429 for exhausted quota is a rate_limit that is not retried', async () => {
    const h = harness();
    h.responses.push(h.json(429, { error: { message: 'You exceeded your current quota', type: 'insufficient_quota', code: 'credit_balance_exhausted' } }));
    const r = await complete(req(), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: 1 });
    expect(err(r)).toMatchObject({ kind: 'rate_limit', retryable: false });
  });

  it('gives up at once when Retry-After is beyond the cap', async () => {
    const h = harness();
    h.responses.push(h.json(429, {}, { 'retry-after': '3600' }));
    expect(await complete(req(), h.deps)).toMatchObject({ ok: false, attempts: 1 });
  });

  it('uses Google RetryInfo when there is no Retry-After header', async () => {
    const h = harness();
    h.responses.push(
      h.json(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'rate', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }] } }),
    );
    h.responses.push(h.stream(GOOGLE_OK));
    expect(await complete(req({ provider: 'google' }), h.deps)).toMatchObject({ ok: true, attempts: 2 });
    expect(h.sleep).toHaveBeenCalledWith(7000, undefined);
  });

  it('500 is retried up to the attempt cap with exponential backoff and jitter', async () => {
    const h = harness();
    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(h.json(500, { error: { message: 'boom', type: 'server_error' } }));
    const r = await complete(req(), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'server', httpStatus: 500, retryable: true });
    const waits = h.sleep.mock.calls.map(([ms]) => ms);
    expect(waits).toHaveLength(MAX_ATTEMPTS - 1);
    expect(waits[0]).toBeGreaterThanOrEqual(500);
    expect(waits[0]).toBeLessThanOrEqual(1000);
    expect(waits[1]).toBeGreaterThanOrEqual(1000);
    expect(waits[1]).toBeLessThanOrEqual(2000);
  });

  it('a request can set a longer base wait between attempts', async () => {
    const h = harness();
    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(h.json(429, { error: { message: 'busy', code: '1305' } }));
    const r = await complete({ ...req(), retryDelayMs: 20_000 }, h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    const waits = h.sleep.mock.calls.map(([ms]) => ms);
    expect(waits[0]).toBeGreaterThanOrEqual(10_000);
    expect(waits[0]).toBeLessThanOrEqual(20_000);
    expect(waits[1]).toBeGreaterThanOrEqual(20_000);
    expect(waits[1]).toBeLessThanOrEqual(40_000);
  });

  it('529 and 503 are overloaded and retried', async () => {
    const h = harness();
    h.responses.push(h.json(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }));
    h.responses.push(h.stream(ANTHROPIC_OK));
    expect(await complete(req({ provider: 'anthropic' }), h.deps)).toMatchObject({ ok: true, attempts: 2 });

    h.responses.push(...Array.from({ length: MAX_ATTEMPTS }, () => h.json(503, { error: { code: 503, status: 'UNAVAILABLE', message: 'overloaded' } })));
    const r = await complete(req({ provider: 'google' }), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'overloaded', retryable: true });
  });

  it('respects x-should-retry: false', async () => {
    const h = harness();
    h.responses.push(h.json(500, { type: 'error', error: { type: 'api_error', message: 'no' } }, { 'x-should-retry': 'false' }));
    const r = await complete(req({ provider: 'anthropic' }), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: 1 });
    expect(err(r).retryable).toBe(false);
  });

  it('a network error is retried and reported as network', async () => {
    const h = harness();
    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(() => Promise.reject(new TypeError('fetch failed', { cause: new Error('ECONNRESET') })));
    const r = await complete(req(), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'network', httpStatus: null, retryable: true });
    expect(err(r).message).toContain('ECONNRESET');
  });

  it('times out via AbortSignal, then retries', async () => {
    const h = harness();
    const hang = () => {
      const signal = h.calls.at(-1)!.init.signal!;
      return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    };
    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(hang);
    const r = await complete(req({ timeoutMs: 15 }), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'timeout', retryable: true });
  });

  it("throws when the caller's signal aborts", async () => {
    const h = harness();
    const controller = new AbortController();
    h.responses.push(() => {
      controller.abort(new Error('shutdown'));
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });
    await expect(complete(req({ signal: controller.signal }), h.deps)).rejects.toThrow('shutdown');
  });

  it('a stream cut mid-way is a failure, not a truncated success, and is retried', async () => {
    const h = harness();
    h.responses.push(h.stream(OPENAI_OK, { cutAfter: 210 }));
    h.responses.push(h.stream(OPENAI_OK));
    expect(await complete(req(), h.deps)).toMatchObject({ ok: true, attempts: 2, text: 'Héllo wörld' });

    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(h.stream(OPENAI_OK, { cutAfter: 210 }));
    const r = await complete(req(), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'network', httpStatus: 200, retryable: true });
  });

  it('a stream that closes cleanly without its terminal event is a failure', async () => {
    const h = harness();
    const truncated = ANTHROPIC_OK.slice(0, ANTHROPIC_OK.indexOf('event: message_delta'));
    for (let i = 0; i < MAX_ATTEMPTS; i++) h.responses.push(h.stream(truncated));
    const r = await complete(req({ provider: 'anthropic' }), h.deps);
    expect(r).toMatchObject({ ok: false, attempts: MAX_ATTEMPTS });
    expect(err(r)).toMatchObject({ kind: 'network', httpStatus: 200, retryable: true });
  });

  it('an error event inside the stream is classified from its type', async () => {
    const h = harness();
    const head = ANTHROPIC_OK.slice(0, ANTHROPIC_OK.indexOf('event: content_block_delta'));
    h.responses.push(h.stream(`${head}event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n`));
    h.responses.push(h.stream(ANTHROPIC_OK));
    expect(await complete(req({ provider: 'anthropic' }), h.deps)).toMatchObject({ ok: true, attempts: 2 });

    // OpenRouter: upstream failure after the 200, with a numeric code.
    h.responses.push(h.stream(sseOf({ error: { code: 400, message: 'upstream rejected' }, choices: [{ delta: {}, finish_reason: 'error' }] })));
    expect(err(await complete(req({ provider: 'openrouter' }), h.deps))).toMatchObject({ kind: 'bad_request', httpStatus: 200, retryable: false });
  });

  it('throws on programmer errors', async () => {
    await expect(complete(req({ provider: 'nope' }))).rejects.toThrow('Unknown provider');
    await expect(complete(req({ provider: 'mock' }))).rejects.toThrow('createMockComplete');
  });
});
