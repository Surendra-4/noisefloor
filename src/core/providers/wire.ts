import type { CompletionErrorKind, CompletionOk, CompletionRequest } from '@/core/types';
import type { ProviderInfo } from './registry';
import type { SseEvent } from './sse';

/** What an adapter collects from one stream, besides the text. */
export interface StreamDraft {
  finishReason: CompletionOk['finishReason'] | null;
  inputTokens: number | null;
  outputTokens: number | null;
  servedModel: string | null;
  fingerprint: string | null;
  /** The provider signalled the end of the response. A stream that closes without it was cut. */
  complete: boolean;
}

/** One HTTP wire format: how to ask, and how to read the streamed answer. */
export interface Wire {
  request(info: ProviderInfo, req: CompletionRequest): { url: string; headers: Record<string, string>; body: Record<string, unknown> };
  /** Folds one event into the draft and returns the output text it carried ('' when none). Throws `StreamError` for an error reported inside the stream. */
  parse(event: SseEvent, draft: StreamDraft): string;
}

/** An error the provider reported after the HTTP 200, inside the stream. `code` is the provider's error type/status string. */
export class StreamError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/** Error-kind guess from a provider's error type or status string (e.g. "overloaded_error", "RESOURCE_EXHAUSTED"). */
export function kindFromCode(code: string): CompletionErrorKind {
  const c = code.toLowerCase();
  if (/overload|unavailable/.test(c)) return 'overloaded';
  if (/rate_limit|resource_exhausted|slow_down|quota/.test(c)) return 'rate_limit';
  if (/timeout|deadline/.test(c)) return 'timeout';
  if (/auth|permission|billing/.test(c)) return 'auth';
  if (/not_found/.test(c)) return 'not_found';
  if (/content_filter|content_policy|safety/.test(c)) return 'content_filter';
  // A prompt over the model's context window is refused the same way every time, so it must not read as a server error.
  if (/invalid|bad_request|too_large|precondition|context_length|context_window/.test(c)) return 'bad_request';
  return 'server';
}

/** Recursive merge of plain objects, so `extraBody` can add to a nested config without replacing it. */
export function mergeBody(base: Record<string, unknown>, extra: Record<string, unknown> | undefined): Record<string, unknown> {
  const out = { ...base };
  for (const [key, value] of Object.entries(extra ?? {})) {
    const current = out[key];
    out[key] = isPlainObject(current) && isPlainObject(value) ? mergeBody(current, value) : value;
  }
  return out;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON.parse for event payloads; a malformed payload means the stream is corrupt, which is a failed call. */
export function parseJson(data: string): Record<string, unknown> {
  try {
    return JSON.parse(data) as Record<string, unknown>;
  } catch {
    throw new StreamError(`malformed stream event: ${data.slice(0, 120)}`, 'server');
  }
}
