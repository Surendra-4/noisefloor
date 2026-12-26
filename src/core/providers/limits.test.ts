import { describe, expect, it, vi } from 'vitest';
import type { CompletionErr } from '@/core/types';
import { complete } from './index';

/*
 * What happens at a model's token limits: an answer cut off by the output cap is a finished call that says
 * so, and a prompt over the context window is an API error (never a failed test) that is not sent again.
 */

const KEY = 'sk-test-SECRET-123';
const sse = (...events: object[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

/** One call; every attempt gets the same answer, so a retry shows in `attempts`. */
async function ask(provider: string, body: string, status = 200) {
  const fetch = vi.fn(async () => new Response(body, { status }));
  const result = await complete(
    { provider, apiModel: 'm', apiKey: KEY, prompt: 'x', maxOutputTokens: 16, timeoutMs: 5_000 },
    { fetch: fetch as unknown as typeof globalThis.fetch, sleep: async () => {} },
  );
  expect(fetch).toHaveBeenCalledTimes(result.attempts);
  return result;
}

describe('an answer cut off by the output cap', () => {
  it.each([
    ['openai', `${sse({ choices: [{ delta: { content: 'The answer is' }, finish_reason: 'length' }] })}data: [DONE]\n\n`],
    [
      'anthropic',
      sse({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'The answer is' } }, { type: 'message_delta', delta: { stop_reason: 'max_tokens' } }, { type: 'message_stop' }),
    ],
    ['google', sse({ candidates: [{ content: { parts: [{ text: 'The answer is' }] }, finishReason: 'MAX_TOKENS' }] })],
  ])('%s: the call succeeded, with the text so far and the reason', async (provider, body) => {
    expect(await ask(provider, body)).toMatchObject({ ok: true, text: 'The answer is', finishReason: 'length', attempts: 1 });
  });
});

describe('a prompt over the context window', () => {
  const tooLong = 'maximum context length exceeded';
  it.each([
    ['openai', 400, { error: { message: tooLong, type: 'invalid_request_error', param: 'messages', code: 'context_length_exceeded' } }],
    ['anthropic', 400, { type: 'error', error: { type: 'invalid_request_error', message: tooLong } }],
    ['anthropic', 413, { type: 'error', error: { type: 'request_too_large', message: tooLong } }],
    ['google', 400, { error: { code: 400, message: tooLong, status: 'INVALID_ARGUMENT' } }],
    ['groq', 413, { error: { message: tooLong, type: 'tokens', code: 'rate_limit_exceeded' } }],
  ])('%s, HTTP %i: a rejected request, sent once', async (provider, status, body) => {
    const result = await ask(provider, JSON.stringify(body), status);
    expect(result).toMatchObject({ ok: false, attempts: 1, error: { kind: 'bad_request', httpStatus: status, retryable: false } });
    expect((result as CompletionErr).error.message).toContain(tooLong);
  });

  it.each([['context_length_exceeded'], ['model_context_window_exceeded'], [400]])('reported inside the stream as %s: the same', async (code) => {
    const body = sse({ choices: [{ delta: { content: '' } }] }, { error: { message: tooLong, type: 'invalid_request_error', code } });
    expect(await ask('openrouter', body)).toMatchObject({ ok: false, attempts: 1, error: { kind: 'bad_request', retryable: false } });
  });
});

describe('provider error text', () => {
  it('is one line of at most 300 characters, without the key or control characters', async () => {
    const message = `Bad request for ${KEY}\r\n\r\nDetails: https://evil.example\u001b[31m\u0000${' very'.repeat(200)}`;
    const result = (await ask('openai', JSON.stringify({ error: { message } }), 400)) as CompletionErr;
    expect(result.error.message).toMatch(/^HTTP 400: Bad request for \[redacted\] Details: https:\/\/evil\.example \[31m very very/);
    expect(result.error.message).not.toMatch(/\p{Cc}/u);
    expect(result.error.message).toHaveLength(300);
  });
});
