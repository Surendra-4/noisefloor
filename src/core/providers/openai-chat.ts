/**
 * OpenAI Chat Completions, streamed; also the wire format of the OpenAI-compatible hosts in the registry.
 * Docs relied on (read 2026-12-20; platform.openai.com/docs now redirects to developers.openai.com):
 * - https://developers.openai.com/api/reference/resources/chat (max_completion_tokens incl. reasoning; max_tokens deprecated; stream_options.include_usage; [DONE])
 * - https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events (chunk fields, finish_reason values, system_fingerprint)
 * - https://developers.openai.com/api/docs/guides/error-codes (status codes, quota vs rate-limit 429s, 503 overload)
 * - https://developers.openai.com/api/docs/guides/rate-limits (Retry-After)
 * - https://openrouter.ai/docs/api/reference/streaming, https://openrouter.ai/docs/api/reference/parameters (usage always sent; errors after start arrive as a chunk with `error`)
 * - https://docs.grok.com/developers/rest-api-reference/inference/chat-completions, https://docs.grok.com/developers/model-capabilities/text/streaming
 * - https://docs.mistral.ai/api/endpoint/chat, https://docs.mistral.ai/resources/release-notes/2024-01-11-strict-api-parameter-validation
 * - https://api-docs.deepseek.com/api/create-chat-completion
 * - https://console.groq.com/docs/api-reference
 * - https://docs.together.ai/reference/chat-completions-1, https://docs.together.ai/docs/gpt-oss
 * - https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities (anonymous access sends no Authorization header)
 * - https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/ (both cap names were honoured by every model tried on 2026-12-24)
 * - https://docs.z.ai/api-reference/introduction, https://docs.z.ai/guides/capabilities/streaming (usage arrives in the last chunk unasked)
 * - https://kilo.ai/docs/gateway/authentication (free models answer without a key; usage arrived in the last chunk unasked on 2026-12-24)
 */
import { baseUrlOf } from './registry';
import { parseJson, StreamError, mergeBody, type StreamDraft, type Wire } from './wire';

interface Chunk {
  model?: string;
  system_fingerprint?: string | null;
  choices?: { delta?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  usage?: Usage | null;
  /** Groq's metadata block; where its streamed usage lands is undocumented, so read both places. */
  x_groq?: { usage?: Usage };
  error?: { message?: string; type?: string; code?: string | number };
}

interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

/**
 * Per-host request differences. `cap` is the output-token cap's name: OpenAI deprecated `max_tokens` for
 * `max_completion_tokens` (which counts reasoning tokens), and OpenRouter, xAI and Groq followed; Mistral,
 * DeepSeek and Together document only `max_tokens`; OVHcloud accepts either. `includeUsage` sends `stream_options.include_usage`,
 * which Mistral's strict schema would reject and OpenRouter and Together do not need (they always send usage).
 */
const HOSTS: Record<string, { cap: 'max_completion_tokens' | 'max_tokens'; includeUsage: boolean }> = {
  openai: { cap: 'max_completion_tokens', includeUsage: true },
  openrouter: { cap: 'max_completion_tokens', includeUsage: false },
  xai: { cap: 'max_completion_tokens', includeUsage: true },
  groq: { cap: 'max_completion_tokens', includeUsage: true },
  deepseek: { cap: 'max_tokens', includeUsage: true },
  mistral: { cap: 'max_tokens', includeUsage: false },
  together: { cap: 'max_tokens', includeUsage: false },
  ovh: { cap: 'max_completion_tokens', includeUsage: true },
  cloudflare: { cap: 'max_completion_tokens', includeUsage: true },
  zai: { cap: 'max_tokens', includeUsage: false },
  kilo: { cap: 'max_tokens', includeUsage: false },
};

const FINISH: Record<string, StreamDraft['finishReason']> = { stop: 'stop', length: 'length', content_filter: 'content_filter' };

export const openaiChat: Wire = {
  request(info, req) {
    const host = HOSTS[info.id];
    if (!host) throw new Error(`No openai-chat settings for provider "${info.id}"`);
    // A provider that takes no key gets no Authorization header at all.
    const headers: Record<string, string> = req.apiKey ? { authorization: `Bearer ${req.apiKey}` } : {};
    return {
      url: `${baseUrlOf(info)}/chat/completions`,
      headers,
      body: mergeBody(
        {
          model: req.apiModel,
          messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), { role: 'user', content: req.prompt }],
          [host.cap]: req.maxOutputTokens,
          stream: true,
          ...(host.includeUsage ? { stream_options: { include_usage: true } } : {}),
        },
        req.extraBody,
      ),
    };
  },

  parse({ data }, draft) {
    if (data === '[DONE]') {
      draft.complete = true;
      return '';
    }
    const chunk = parseJson(data) as Chunk;
    // OpenRouter reports upstream failures after the 200 as a chunk carrying an HTTP-like numeric code.
    if (chunk.error) throw new StreamError(chunk.error.message ?? 'stream error', String(chunk.error.code ?? chunk.error.type ?? 'server'));
    if (chunk.model) draft.servedModel = chunk.model;
    if (chunk.system_fingerprint) draft.fingerprint = chunk.system_fingerprint;
    const usage = chunk.usage ?? chunk.x_groq?.usage;
    if (usage) {
      draft.inputTokens = usage.prompt_tokens ?? null;
      draft.outputTokens = usage.completion_tokens ?? null;
    }
    const choice = chunk.choices?.[0];
    if (choice?.finish_reason) draft.finishReason = FINISH[choice.finish_reason] ?? 'other';
    // A refusal is the model's answer: keep its text so the refusal detector sees it.
    return (choice?.delta?.content ?? '') + (choice?.delta?.refusal ?? '');
  },
};
