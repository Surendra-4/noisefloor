/**
 * Contracts shared across the runner, the private monitors and the web app.
 * Pure types only: no imports, no runtime code.
 */

/** Key into the provider registry (`src/core/providers/registry.ts`), e.g. "openai", "anthropic", "mock". */
export type ProviderId = string;

/** Published list price for a model. Never guessed: every entry carries the page it was read from. */
export interface Pricing {
  /** USD per million input tokens. */
  inputPerMTok: number;
  /** USD per million output tokens (reasoning tokens are billed as output). */
  outputPerMTok: number;
  /** Day the price was read, YYYY-MM-DD. */
  asOf: string;
  /** URL of the pricing page the numbers came from. */
  source: string;
}

/** A publicly tracked model. Defined in `src/config/models.ts`; mirrored into the `models` table. */
export interface ModelSpec {
  /** Stable public id and URL path: `${provider}/${slug}`, segments match [a-z0-9.-]+. */
  id: string;
  provider: ProviderId;
  /** The model string sent to the API. */
  apiModel: string;
  /** Display name, e.g. "GPT-5.5". */
  name: string;
  /** Who trains the model, e.g. "OpenAI". Differs from the provider when a host serves someone else's model. */
  vendor: string;
  /** True when `apiModel` is a dated snapshot the vendor says will not change; false for a moving alias. */
  pinned: boolean;
  pricing: Pricing | null;
  /** Extra fields merged into the request body (e.g. a reasoning-effort setting). Part of the harness version. */
  extraBody?: Record<string, unknown>;
  /** Most requests a minute the daily run sends, for a key whose plan allows fewer than the run would otherwise send. */
  requestsPerMinute?: number;
  /** Most requests in flight at once, where the provider allows fewer than the run's default. */
  concurrency?: number;
  /**
   * Wait before the second attempt of a failed request, in place of the default of about a second; it doubles
   * before the third. For a provider whose refusals last longer than the default waits.
   */
  retryDelayMs?: number;
  /** True for simulated models served by the mock provider. Always labelled as simulated in the UI. */
  simulated?: boolean;
  /** True when the daily run pays the provider for this model's requests; the other tracked models run on a free tier. */
  paidKey?: boolean;
}

export interface CompletionRequest {
  provider: ProviderId;
  apiModel: string;
  apiKey: string;
  system?: string;
  prompt: string;
  /** Hard cap on billed output tokens (includes reasoning tokens where the provider counts them). */
  maxOutputTokens: number;
  timeoutMs: number;
  extraBody?: Record<string, unknown>;
  /** Base wait between attempts when the provider names none; see `ModelSpec.retryDelayMs`. */
  retryDelayMs?: number;
  signal?: AbortSignal;
}

export type CompletionErrorKind =
  | 'rate_limit'
  | 'overloaded'
  | 'server'
  | 'timeout'
  | 'network'
  | 'auth'
  | 'not_found'
  | 'bad_request'
  | 'content_filter';

export interface CompletionOk {
  ok: true;
  text: string;
  finishReason: 'stop' | 'length' | 'content_filter' | 'other';
  /** Wall time from request start to the last byte, for the successful attempt only. */
  latencyMs: number;
  /** Time to the first streamed output token; null when the provider did not stream. */
  ttftMs: number | null;
  inputTokens: number | null;
  /** Billed output tokens, reasoning included. */
  outputTokens: number | null;
  /** Model id the provider says it served (reveals where an alias points). */
  servedModel: string | null;
  /** Backend fingerprint when the provider exposes one. */
  fingerprint: string | null;
  /** 1 when the first attempt succeeded. */
  attempts: number;
}

export interface CompletionErr {
  ok: false;
  error: {
    kind: CompletionErrorKind;
    message: string;
    httpStatus: number | null;
    retryable: boolean;
  };
  latencyMs: number;
  attempts: number;
}

/**
 * A failed call is never a failed test. `ok: false` results are stored as errors and
 * excluded from every quality denominator.
 */
export type CompletionResult = CompletionOk | CompletionErr;

/** Calendar day in UTC, YYYY-MM-DD. All public series are keyed by UTC day. */
export type Day = string;
