/**
 * Anthropic Messages API, streamed.
 * Docs relied on (read 2026-12-20):
 * - https://platform.claude.com/docs/en/build-with-claude/streaming (event flow, cumulative usage in message_delta, error events)
 * - https://platform.claude.com/docs/en/api/errors (status codes, x-should-retry, retry-after, 529 overloaded)
 * - https://platform.claude.com/docs/en/api/migration-2026-10-21 (API version header; sampling parameters now rejected)
 * - https://platform.claude.com/docs/en/models/overview (model ids)
 */
import { parseJson, StreamError, mergeBody, type StreamDraft, type Wire } from './wire';

interface Usage {
  input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  output_tokens?: number;
}

const FINISH: Record<string, StreamDraft['finishReason']> = {
  end_turn: 'stop',
  stop_sequence: 'stop',
  max_tokens: 'length',
  refusal: 'content_filter',
};

/** Cached tokens are input too; counting them keeps cost right if a provider-side cache ever kicks in. */
const inputOf = (u: Usage) =>
  u.input_tokens === undefined ? null : u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);

export const anthropicMessages: Wire = {
  request(info, req) {
    return {
      url: `${info.baseUrl}/messages`,
      headers: { 'x-api-key': req.apiKey, 'anthropic-version': '2026-10-21' },
      body: mergeBody(
        {
          model: req.apiModel,
          // Anthropic's cap counts thinking tokens too, so it is the billed-output cap the contract asks for.
          max_tokens: req.maxOutputTokens,
          ...(req.system ? { system: req.system } : {}),
          messages: [{ role: 'user', content: req.prompt }],
          stream: true,
        },
        req.extraBody,
      ),
    };
  },

  parse({ data }, draft) {
    const ev = parseJson(data);
    switch (ev.type) {
      case 'message_start': {
        const message = ev.message as { model?: string; usage?: Usage } | undefined;
        draft.servedModel = message?.model ?? null;
        if (message?.usage) {
          draft.inputTokens = inputOf(message.usage);
          draft.outputTokens = message.usage.output_tokens ?? null;
        }
        return '';
      }
      case 'content_block_delta': {
        const delta = ev.delta as { type?: string; text?: string } | undefined;
        return delta?.type === 'text_delta' ? (delta.text ?? '') : '';
      }
      case 'message_delta': {
        const stop = (ev.delta as { stop_reason?: string | null } | undefined)?.stop_reason;
        if (stop) draft.finishReason = FINISH[stop] ?? 'other';
        // Counts in message_delta are cumulative, so the last one wins.
        const usage = ev.usage as Usage | undefined;
        if (usage?.output_tokens !== undefined) draft.outputTokens = usage.output_tokens;
        if (usage?.input_tokens !== undefined) draft.inputTokens = inputOf(usage);
        return '';
      }
      case 'message_stop':
        draft.complete = true;
        return '';
      case 'error': {
        const error = ev.error as { type?: string; message?: string } | undefined;
        throw new StreamError(error?.message ?? 'stream error', error?.type ?? 'server');
      }
      default:
        // ping, content_block_start/stop, and event types added later.
        return '';
    }
  },
};
