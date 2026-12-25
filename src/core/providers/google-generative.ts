/**
 * Google Gemini API, `streamGenerateContent` with `alt=sse`.
 * Docs relied on (read 2026-12-20; ai.google.dev now redirects to aistudio.google.com):
 * - https://aistudio.google.com/api-reference/generate-content/stream-generate-content (URL, body, chunk shape)
 * - https://aistudio.google.com/api-reference/generate-content (finishReason and blockReason enums, usageMetadata)
 * - https://aistudio.google.com/docs/thinking?generate-content=true (maxOutputTokens includes thought tokens; thoughts billed as output)
 * - https://aistudio.google.com/docs/api-errors?generate-content=true (status codes, error body)
 * Google labels generateContent "legacy" in favour of the Interactions API but states existing integrations stay supported.
 */
import { parseJson, StreamError, mergeBody, type StreamDraft, type Wire } from './wire';

interface Chunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
  error?: { message?: string; status?: string };
}

const FILTERED = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'ESCALATION', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT']);

function finish(reason: string): StreamDraft['finishReason'] {
  if (reason === 'STOP') return 'stop';
  // CONTINUATION: the per-request token limit was reached with generation unfinished.
  if (reason === 'MAX_TOKENS' || reason === 'CONTINUATION') return 'length';
  return FILTERED.has(reason) ? 'content_filter' : 'other';
}

export const googleGenerative: Wire = {
  request(info, req) {
    return {
      url: `${info.baseUrl}/models/${encodeURIComponent(req.apiModel)}:streamGenerateContent?alt=sse`,
      headers: { 'x-goog-api-key': req.apiKey },
      body: mergeBody(
        {
          contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
          ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
          // Counts thought tokens too, so it caps billed output as the contract asks.
          generationConfig: { maxOutputTokens: req.maxOutputTokens },
        },
        req.extraBody,
      ),
    };
  },

  parse({ data }, draft) {
    const chunk = parseJson(data) as Chunk;
    if (chunk.error) throw new StreamError(chunk.error.message ?? 'stream error', chunk.error.status ?? 'server');
    if (chunk.modelVersion) draft.servedModel = chunk.modelVersion;

    const usage = chunk.usageMetadata;
    if (usage?.promptTokenCount !== undefined) draft.inputTokens = usage.promptTokenCount;
    // candidatesTokenCount excludes thoughts; both are billed as output.
    if (usage?.candidatesTokenCount !== undefined || usage?.thoughtsTokenCount !== undefined) {
      draft.outputTokens = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
    }

    const candidate = chunk.candidates?.[0];
    if (!candidate && chunk.promptFeedback?.blockReason) {
      // The prompt itself was blocked: a complete answer with no text.
      draft.finishReason = 'content_filter';
      draft.complete = true;
    }
    if (candidate?.finishReason && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED') {
      draft.finishReason = finish(candidate.finishReason);
      draft.complete = true;
    }
    // Thought summaries are opt-in, but skip them in case extraBody turns them on: they are not output text.
    return (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? '')
      .join('');
  },
};
