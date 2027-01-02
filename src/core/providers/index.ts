/**
 * `complete()`: one streamed completion against a registered provider, with timing, usage,
 * error classification and bounded retries. Provider and network failures come back as
 * `ok: false` and are never thrown; a caller's abort and programmer errors are thrown.
 *
 * The mock provider is not served here: build it with `createMockComplete()` (./mock) and route
 * `provider: 'mock'` requests to it.
 */
import { setTimeout as delay } from 'node:timers/promises';
import type { CompletionErr, CompletionErrorKind, CompletionOk, CompletionRequest, CompletionResult } from '@/core/types';
import { anthropicMessages } from './anthropic-messages';
import { googleGenerative } from './google-generative';
import { openaiChat } from './openai-chat';
import { PROVIDERS, type ProviderInfo } from './registry';
import { readSse } from './sse';
import { kindFromCode, StreamError, type StreamDraft, type Wire } from './wire';

export type Complete = (req: CompletionRequest) => Promise<CompletionResult>;

/** Injected only by tests. */
export interface CompleteDeps {
  fetch: typeof fetch;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Monotonic milliseconds. */
  now: () => number;
}

export const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 1_000;
/** A Retry-After longer than this will not reopen within one call; give up rather than hold a worker. */
const MAX_RETRY_DELAY_MS = 60_000;
const PROVIDER_TEXT_LIMIT = 300;
/**
 * Text a provider wrote, cut to one line of bounded length without control characters: it is stored, shown and
 * quoted in alerts, where a line break could pass for a line of the alert's own.
 */
const oneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, PROVIDER_TEXT_LIMIT);
const RETRYABLE = new Set<CompletionErrorKind>(['rate_limit', 'overloaded', 'server', 'timeout', 'network']);
/** Out of credit or over a spend cap: a 429 that no amount of waiting inside one call fixes. */
const NO_RETRY_CODE = /quota|spend_limit|usage_limit|credit|billing/i;

const WIRES: Record<Exclude<ProviderInfo['wire'], 'mock'>, Wire> = {
  'openai-chat': openaiChat,
  'anthropic-messages': anthropicMessages,
  'google-generative': googleGenerative,
};

const defaultDeps: CompleteDeps = {
  // Looked up per call, so a test or instrumentation that replaces the global fetch still applies.
  fetch: (...args) => fetch(...args),
  sleep: (ms, signal) => delay(ms, undefined, { signal }),
  now: () => performance.now(),
};

type Attempt =
  | { ok: true; result: Omit<CompletionOk, 'attempts'> }
  | { ok: false; error: CompletionErr['error']; latencyMs: number; retryAfterMs: number | null };

export async function complete(req: CompletionRequest, deps: Partial<CompleteDeps> = {}): Promise<CompletionResult> {
  const info = PROVIDERS[req.provider];
  if (!info) throw new Error(`Unknown provider "${req.provider}"`);
  if (info.wire === 'mock') throw new Error('The mock provider is served by createMockComplete(), not complete()');
  const d = { ...defaultDeps, ...deps };
  const wire = WIRES[info.wire];

  for (let attempts = 1; ; attempts++) {
    const r = await attempt(wire, info, req, d);
    if (r.ok) return { ...r.result, attempts };
    const wait = r.retryAfterMs ?? backoff(attempts, req.retryDelayMs);
    if (!r.error.retryable || attempts === MAX_ATTEMPTS || wait > MAX_RETRY_DELAY_MS) {
      return { ok: false, error: r.error, latencyMs: r.latencyMs, attempts };
    }
    await d.sleep(wait, req.signal);
  }
}

/** Exponential backoff with jitter, so parallel workers that failed together do not retry together. */
const backoff = (attempt: number, base = BASE_DELAY_MS) => base * 2 ** (attempt - 1) * (0.5 + Math.random() / 2);

async function attempt(wire: Wire, info: ProviderInfo, req: CompletionRequest, d: CompleteDeps): Promise<Attempt> {
  const { url, headers, body } = wire.request(info, req);
  const timeout = AbortSignal.timeout(req.timeoutMs);
  const signal = req.signal ? AbortSignal.any([timeout, req.signal]) : timeout;
  const start = d.now();
  let status: number | null = null;
  const fail = (kind: CompletionErrorKind, message: string, code = '', retryAfterMs: number | null = null, shouldRetry: string | null = null): Attempt => ({
    ok: false,
    error: {
      kind,
      // Never echo the key, even if a provider's error text quotes it back.
      message: oneLine(message.split(req.apiKey || '\0').join('[redacted]')),
      httpStatus: status,
      retryable: RETRYABLE.has(kind) && !NO_RETRY_CODE.test(code) && shouldRetry !== 'false',
    },
    latencyMs: d.now() - start,
    retryAfterMs,
  });

  try {
    const res = await d.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
    status = res.status;
    if (!res.ok) {
      const err = readErrorBody(await res.text());
      const label = `HTTP ${res.status}${err.code ? ` ${err.code}` : ''}: ${err.message}`;
      // Anthropic documents `x-should-retry`; other providers do not send it.
      return fail(kindFromStatus(res.status, err.code), label, err.code, retryAfter(res.headers) ?? err.retryDelayMs, res.headers.get('x-should-retry'));
    }
    if (!res.body) return fail('server', 'response had no body');

    let text = '';
    let ttftMs: number | null = null;
    const draft: StreamDraft = { finishReason: null, inputTokens: null, outputTokens: null, servedModel: null, fingerprint: null, complete: false };
    for await (const event of readSse(res.body)) {
      const delta = wire.parse(event, draft);
      if (!delta) continue;
      ttftMs ??= d.now() - start;
      text += delta;
    }
    if (!draft.complete) return fail('network', 'stream closed before the response was complete');

    return {
      ok: true,
      result: {
        ok: true,
        text,
        finishReason: draft.finishReason ?? 'other',
        latencyMs: d.now() - start,
        ttftMs,
        inputTokens: draft.inputTokens,
        outputTokens: draft.outputTokens,
        // The wires read JSON without checking types, and a name that is no string must not fail a good call.
        servedModel: typeof draft.servedModel === 'string' ? oneLine(draft.servedModel) || null : null,
        fingerprint: draft.fingerprint,
      },
    };
  } catch (e) {
    if (req.signal?.aborted) throw req.signal.reason;
    if (timeout.aborted) return fail('timeout', `no complete response within ${req.timeoutMs} ms`);
    if (e instanceof StreamError) {
      const kind = /^\d{3}$/.test(e.code) ? kindFromStatus(Number(e.code), '') : kindFromCode(e.code);
      return fail(kind, `stream error ${e.code}: ${e.message}`, e.code);
    }
    const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : '';
    return fail('network', `${e instanceof Error ? e.message : String(e)}${cause}`);
  }
}

function kindFromStatus(status: number, code: string): CompletionErrorKind {
  if (status === 401 || status === 402 || status === 403) return 'auth';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 429) return 'rate_limit';
  if (status === 503 || status === 529) return 'overloaded';
  if (status >= 500) return kindFromCode(code) === 'timeout' ? 'timeout' : 'server';
  return kindFromCode(code) === 'content_filter' ? 'content_filter' : 'bad_request';
}

/** Error bodies differ: `{error:{message,type,code}}` (OpenAI style), `{type:'error',error:{type,message}}` (Anthropic), `{error:{code,message,status,details}}` (Google). */
function readErrorBody(text: string): { code: string; message: string; retryDelayMs: number | null } {
  let parsed: { error?: unknown } | null;
  try {
    parsed = JSON.parse(text) as { error?: unknown } | null;
  } catch {
    return { code: '', message: text.trim() || 'no error body', retryDelayMs: null };
  }
  const e = (parsed?.error ?? parsed ?? {}) as { message?: unknown; type?: unknown; code?: unknown; status?: unknown; details?: unknown };
  const code = [e.type, e.code, e.status].filter((v) => typeof v === 'string').join(' ');
  // google.rpc.RetryInfo, e.g. { "@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "7s" }.
  const retryInfo = Array.isArray(e.details)
    ? (e.details as { '@type'?: string; retryDelay?: string }[]).find((x) => x['@type']?.endsWith('RetryInfo'))
    : undefined;
  const retrySeconds = Number.parseFloat(retryInfo?.retryDelay ?? '');
  return {
    code,
    message: typeof e.message === 'string' ? e.message : text,
    retryDelayMs: Number.isFinite(retrySeconds) ? retrySeconds * 1000 : null,
  };
}

/** `Retry-After` as delta-seconds or an HTTP date (RFC 9110 §10.2.3). */
function retryAfter(headers: Headers): number | null {
  const raw = headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(raw);
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now());
}
