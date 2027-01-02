/**
 * Models the public site tracks, and the simulated demo models.
 *
 * Every real entry was checked on 2026-12-20 against the pages of whoever serves it: the vendor, or the
 * host for an open-weight model (URL in `pricing.source`; model-id pages noted beside each entry). `pinned`
 * is true only where they state the id is a fixed snapshot; ids without that statement are treated as
 * moving aliases.
 */
import type { ModelSpec, Pricing } from '@/core/types';

const AS_OF = '2026-12-20';
const price = (inputPerMTok: number, outputPerMTok: number, source: string): Pricing => ({ inputPerMTok, outputPerMTok, asOf: AS_OF, source });

const ANTHROPIC_PRICING = 'https://platform.claude.com/docs/en/about-claude/pricing';
const OPENAI_PRICING = 'https://developers.openai.com/api/docs/pricing';
const GOOGLE_PRICING = 'https://aistudio.google.com/docs/pricing';
const GROQ_MODELS = 'https://console.groq.com/docs/models';
const TOGETHER_MODELS = 'https://docs.together.ai/docs/serverless-models';
const CLOUDFLARE_PRICING = 'https://developers.cloudflare.com/workers-ai/platform/pricing/';
const ZAI_PRICING = 'https://docs.z.ai/guides/overview/pricing';
/** A price read on 2026-12-24, when the free hosts were added. */
const priceDec24 = (inputPerMTok: number, outputPerMTok: number, source: string): Pricing => ({ inputPerMTok, outputPerMTok, asOf: '2026-12-24', source });
/** A price read on 2026-12-29, when the Anthropic models were added. */
const priceDec29 = (inputPerMTok: number, outputPerMTok: number, source: string): Pricing => ({ inputPerMTok, outputPerMTok, asOf: '2026-12-29', source });

/**
 * The models the daily run measures. Most cost nothing to call every day, on a free tier or with no key at all;
 * the ones marked `paidKey` are paid for, and leave this list when their budget ends (see the Anthropic entries at
 * the end). One daily run is 144 requests per model. Free-tier limits were read from the project's rate-limit page
 * (https://aistudio.google.com/rate-limit) on 2026-12-24; Google publishes them nowhere else and may change them.
 * To track a model from UNTRACKED_MODELS, move its entry here and set its provider key;
 * `detectConfig.streamBudget` covers 20 tracked models, and the list now holds 20.
 *
 * `extraBody` switches a model's reasoning step off, or to its lowest level where there is no off switch (GPT OSS).
 * Qwen on OVHcloud keeps its default reasoning, because both lower settings cost it 15 to 25 points.
 * On the first real run with reasoning left on, it used up the output cap on up to half of a model's items and
 * the answer came back empty. Each field below was confirmed with a real request on 2026-12-24, except
 * GLM-4.7-Flash on Z.ai, which was overloaded and takes the field Z.ai documents for its 4.7 series.
 */
export const TRACKED_MODELS: ModelSpec[] = [
  // Free tier: 15 requests a minute, 500 a day; the run sends 12 a minute to stay under it. `pricing` is the paid
  // Standard rate, which a project with no billing account is not charged. https://aistudio.google.com/docs/models
  // lists both as "Stable"; Google says stable models "usually don't change" and silently reroutes retired ids,
  // which is not a pinning promise.
  {
    id: 'google/gemini-3.5-flash-lite',
    provider: 'google',
    apiModel: 'gemini-3.5-flash-lite',
    requestsPerMinute: 12,
    name: 'Gemini 3.5 Flash-Lite',
    vendor: 'Google',
    pinned: false,
    pricing: price(0.3, 2.5, GOOGLE_PRICING),
  },
  {
    id: 'google/gemini-3.1-flash-lite',
    provider: 'google',
    apiModel: 'gemini-3.1-flash-lite',
    requestsPerMinute: 12,
    name: 'Gemini 3.1 Flash-Lite',
    vendor: 'Google',
    pinned: false,
    pricing: price(0.25, 1.5, GOOGLE_PRICING),
  },
  // Gemma 4: open weights, served by Google. Free tier: 30 requests a minute (the run sends 24), 14,400 a day. The pricing page lists
  // input and output as "Free of charge" and the paid tier as "Not available" (read 2026-12-24). Ids are the ones
  // the API's model list returns. Both think by default; `thinkingLevel: 'minimal'` stops it (no thought tokens).
  {
    id: 'google/gemma-4-26b-a4b-it',
    provider: 'google',
    apiModel: 'gemma-4-26b-a4b-it',
    requestsPerMinute: 24,
    name: 'Gemma 4 26B',
    vendor: 'Google',
    extraBody: { generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } },
    pinned: false,
    pricing: { inputPerMTok: 0, outputPerMTok: 0, asOf: '2026-12-24', source: GOOGLE_PRICING },
  },
  {
    id: 'google/gemma-4-31b-it',
    provider: 'google',
    apiModel: 'gemma-4-31b-it',
    requestsPerMinute: 24,
    name: 'Gemma 4 31B',
    vendor: 'Google',
    extraBody: { generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } },
    pinned: false,
    pricing: { inputPerMTok: 0, outputPerMTok: 0, asOf: '2026-12-24', source: GOOGLE_PRICING },
  },
  // Open weights from Alibaba (Apache 2.0), served by OVHcloud AI Endpoints at FP8 and called without an account.
  // Anonymous access allows 2 requests a minute per IP address and per model (its `x-ratelimit-limit-minute` header,
  // 2026-12-24); the run sends 1.9. `pricing` is OVHcloud's price with a key, from its catalog. The id is not a
  // fixed snapshot: OVHcloud redirects a retired id to a newer model. It reasons before answering, and that is
  // left at its default: on the first day its quality score was 90.8% at the default, 75.4% at
  // `reasoning_effort: 'low'` and 65.8% at `'none'`. The reasoning arrives in a field the adapter does not read.
  {
    id: 'ovh/qwen3.8-27b',
    provider: 'ovh',
    apiModel: 'Qwen3.8-27B',
    requestsPerMinute: 1.9,
    name: 'Qwen3.8 27B on OVHcloud',
    vendor: 'Alibaba',
    pinned: false,
    pricing: { inputPerMTok: 0.47, outputPerMTok: 3.19, asOf: '2026-12-24', source: 'https://catalog.endpoints.ai.ovh.net/rest/v1/models_v2' },
  },

  // An open NVIDIA Nemotron model, served by NVIDIA and reached through Kilo's gateway. Without a key the gateway
  // answers for its free models from one request allowance per IP address; Kilo publishes no figure, and on
  // 2026-12-24 and 2026-12-25 it ended after about 100 requests, fewer than a day's 144. With a free account's
  // key (KILO_API_KEY) the remaining requests of 2026-12-25 went through, so the daily run needs that key. The
  // free list can change without notice, and prompts to free models may be used for training
  // (https://kilo.ai/docs/gateway/usage-and-billing). It reasons before answering, in a field the adapter does
  // not read.
  {
    id: 'kilo/nemotron-3.5-super-vl',
    provider: 'kilo',
    apiModel: 'nvidia/nemotron-3.5-super-vl:free',
    requestsPerMinute: 3,
    name: 'Nemotron 3.5 Super VL via Kilo',
    vendor: 'NVIDIA',
    pinned: false,
    pricing: priceDec24(0, 0, 'https://api.kilo.ai/api/gateway/models'),
  },

  // Z.ai's own API. Its pricing page lists both models as "Free" in every column. The account's rate-limit page
  // gives only a cap on requests in flight: 1 for GLM-4.7-Flash, 2 for GLM-4.5-Flash (2026-12-24). Both think
  // by default; `thinking: { type: 'disabled' }` stops it.
  // From 2026-12-30 Z.ai answered many calls with HTTP 429, code 1305 ("The service may be temporarily
  // overloaded"), for minutes at a time, also when no run was going. A refusal returns in about 0.3 s, so an
  // unpaced run spent every item's attempts inside one such spell and kept 94 to 107 of 144 answers a day.
  // Two requests a minute spread the items over about 72 minutes, so a spell costs the few items sent in it.
  // On 2027-01-02 the paced run still kept only 72 and 93 of 144: Z.ai refused a third to two thirds of the
  // calls in every ten minutes of it, and the default waits of one and two seconds let all three attempts for
  // an item fail together. The waits are now about 15 and 30 seconds.
  // GLM-4.7-Flash has open weights (MIT, https://huggingface.co/zai-org/GLM-4.7-Flash); no weights were found
  // for GLM-4.5-Flash. Z.ai publishes no dated snapshot ids.
  {
    id: 'zai/glm-4.7-flash',
    provider: 'zai',
    apiModel: 'glm-4.7-flash',
    concurrency: 1,
    requestsPerMinute: 2,
    retryDelayMs: 20_000,
    name: 'GLM-4.7-Flash',
    vendor: 'Z.ai',
    extraBody: { thinking: { type: 'disabled' } },
    pinned: false,
    pricing: priceDec24(0, 0, ZAI_PRICING),
  },
  {
    id: 'zai/glm-4.5-flash',
    provider: 'zai',
    apiModel: 'glm-4.5-flash',
    concurrency: 2,
    requestsPerMinute: 2,
    retryDelayMs: 20_000,
    name: 'GLM-4.5-Flash',
    vendor: 'Z.ai',
    extraBody: { thinking: { type: 'disabled' } },
    pinned: false,
    pricing: priceDec24(0, 0, ZAI_PRICING),
  },

  // Open-weight models as Cloudflare Workers AI serves them. Every account gets 10,000 Neurons a day free, shared
  // by all its models; `pricing` is the paid rate the Neurons are counted at. Measured on 2026-12-24 with reasoning
  // off, one day of 144 requests used about 1,030 Neurons for Gemma, 1,060 for GPT OSS and 1,700 for Mistral
  // Small. GLM-4.7-Flash and Llama 4 Scout had not completed a day by 2026-12-25 (the allowance was still used up
  // from test runs), so whether all five fit in 10,000 is not yet measured: if they do not, untrack the most
  // expensive. Ids are unversioned and Cloudflare has pointed a retired id at a newer model before. Its terms
  // allow publishing benchmark results together with what is needed to repeat them. Reasoning is switched off
  // through the chat template for Gemma and GLM; GPT OSS has no off switch, so it runs at `reasoning_effort: 'low'`.
  {
    id: 'cloudflare/gemma-4-26b',
    provider: 'cloudflare',
    apiModel: '@cf/google/gemma-4-26b-a4b-it',
    name: 'Gemma 4 26B on Cloudflare',
    vendor: 'Google',
    extraBody: { chat_template_kwargs: { enable_thinking: false } },
    pinned: false,
    pricing: priceDec24(0.1, 0.3, CLOUDFLARE_PRICING),
  },
  {
    id: 'cloudflare/gpt-oss-20b',
    provider: 'cloudflare',
    apiModel: '@cf/openai/gpt-oss-20b',
    name: 'GPT OSS 20B on Cloudflare',
    vendor: 'OpenAI',
    extraBody: { reasoning_effort: 'low' },
    pinned: false,
    pricing: priceDec24(0.2, 0.3, CLOUDFLARE_PRICING),
  },
  {
    id: 'cloudflare/mistral-small-3.1',
    provider: 'cloudflare',
    apiModel: '@cf/mistralai/mistral-small-3.1-24b-instruct',
    name: 'Mistral Small 3.1 on Cloudflare',
    vendor: 'Mistral AI',
    pinned: false,
    pricing: priceDec24(0.351, 0.555, CLOUDFLARE_PRICING),
  },
  {
    id: 'cloudflare/glm-4.7-flash',
    provider: 'cloudflare',
    apiModel: '@cf/zai-org/glm-4.7-flash',
    name: 'GLM-4.7-Flash on Cloudflare',
    vendor: 'Z.ai',
    extraBody: { chat_template_kwargs: { enable_thinking: false } },
    pinned: false,
    pricing: priceDec24(0.06, 0.4, CLOUDFLARE_PRICING),
  },
  {
    id: 'cloudflare/llama-4-scout',
    provider: 'cloudflare',
    apiModel: '@cf/meta/llama-4-scout-17b-16e-instruct',
    name: 'Llama 4 Scout on Cloudflare',
    vendor: 'Meta',
    pinned: false,
    pricing: priceDec24(0.27, 0.85, CLOUDFLARE_PRICING),
  },
  // Anthropic, on a paid key with a fixed budget for one month from 2026-12-29: the four current models and three of
  // the generation before. https://platform.claude.com/docs/en/models/overview: "Every Claude model ID is a pinned
  // snapshot, including the dateless IDs". Prices were read on 2026-12-29. The key's limits, read from the response
  // headers that day, are 1,000 requests a minute or more for each model, so the run needs no pacing. The key's
  // organization also limits how many requests may be in flight at once across all its models, and publishes no
  // figure: on the first run, with four at a time for each of the seven, 9 of 1,008 requests were refused with
  // HTTP 429 after three attempts. The seven run side by side, so each sends one request at a time.
  //
  // Reasoning follows the rule above. Fable 5.2, Opus 5.6 and Sonnet 5.6 have no off switch and run at their lowest
  // effort. Haiku 5.5 and Sonnet 5 take `thinking: { type: 'disabled' }`; Sonnet 5.5 refuses that and takes
  // `between_tools`, which leaves a reply without tools unreasoned. Haiku 4.5 does not reason unless asked. Each
  // field was confirmed with two real requests on 2026-12-29: all were accepted, and no reply held a thinking block.
  // No fallback model is set, on purpose: a reading must be of the model named, so a refusal is recorded as one.
  {
    id: 'anthropic/claude-fable-5-2',
    provider: 'anthropic',
    apiModel: 'claude-fable-5-2',
    name: 'Claude Fable 5.2',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(8, 40, ANTHROPIC_PRICING),
    extraBody: { output_config: { effort: 'low' } },
    concurrency: 1,
    paidKey: true,
  },
  {
    id: 'anthropic/claude-opus-5-6',
    provider: 'anthropic',
    apiModel: 'claude-opus-5-6',
    name: 'Claude Opus 5.6',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(4, 20, ANTHROPIC_PRICING),
    extraBody: { output_config: { effort: 'low' } },
    concurrency: 1,
    paidKey: true,
  },
  {
    id: 'anthropic/claude-sonnet-5-6',
    provider: 'anthropic',
    apiModel: 'claude-sonnet-5-6',
    name: 'Claude Sonnet 5.6',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(2, 10, ANTHROPIC_PRICING),
    extraBody: { output_config: { effort: 'low' } },
    concurrency: 1,
    paidKey: true,
  },
  // Price is the rate for prompts up to 100,000 tokens, which covers every suite item.
  {
    id: 'anthropic/claude-haiku-5-5',
    provider: 'anthropic',
    apiModel: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(0.1, 0.5, ANTHROPIC_PRICING),
    extraBody: { thinking: { type: 'disabled' } },
    concurrency: 1,
    paidKey: true,
  },
  {
    id: 'anthropic/claude-sonnet-5-5',
    provider: 'anthropic',
    apiModel: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(2, 10, ANTHROPIC_PRICING),
    extraBody: { thinking: { type: 'between_tools' } },
    concurrency: 1,
    paidKey: true,
  },
  {
    id: 'anthropic/claude-sonnet-5',
    provider: 'anthropic',
    apiModel: 'claude-sonnet-5',
    name: 'Claude Sonnet 5',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(2, 10, ANTHROPIC_PRICING),
    extraBody: { thinking: { type: 'disabled' } },
    concurrency: 1,
    paidKey: true,
  },
  // The dated id is the one Anthropic's model list returns; `claude-haiku-4-5` is served as the same snapshot.
  {
    id: 'anthropic/claude-haiku-4-5',
    provider: 'anthropic',
    apiModel: 'claude-haiku-4-5-20251001',
    name: 'Claude Haiku 4.5',
    vendor: 'Anthropic',
    pinned: true,
    pricing: priceDec29(1, 5, ANTHROPIC_PRICING),
    concurrency: 1,
    paidKey: true,
  },
];

/**
 * Checked but not tracked: each needs a paid key to carry the daily run. Kept with prices and sources so that one
 * can be tracked later, and so the monitor form can show an example model id for every provider.
 */
export const UNTRACKED_MODELS: ModelSpec[] = [
  // https://developers.openai.com/api/docs/models/gpt-6.3-astra: flagship. No dated snapshot is published.
  // Price is the short-context rate (prompts up to 272K tokens), which covers every suite item.
  {
    id: 'openai/gpt-6.3-astra',
    provider: 'openai',
    apiModel: 'gpt-6.3-astra',
    name: 'GPT-6.3 Astra',
    vendor: 'OpenAI',
    pinned: false,
    pricing: price(8, 40, OPENAI_PRICING),
  },
  // https://developers.openai.com/api/docs/models/gpt-6-luna: small model. No dated snapshot is published.
  {
    id: 'openai/gpt-6-luna',
    provider: 'openai',
    apiModel: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    vendor: 'OpenAI',
    pinned: false,
    pricing: price(0.1, 0.5, OPENAI_PRICING),
  },
  // https://aistudio.google.com/docs/models/gemini-4-carbon: listed as "Stable". Google says stable models
  // "usually don't change" and silently reroutes retired ids, which is not a pinning promise. Not on the free tier.
  {
    id: 'google/gemini-4-carbon',
    provider: 'google',
    apiModel: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    vendor: 'Google',
    pinned: false,
    pricing: price(4, 20, GOOGLE_PRICING),
  },
  // The four below are "Free of charge" on the Gemini API free tier per the pricing page, but its limit is 20
  // requests a day each (AI Studio rate-limit page, 2026-12-24), a fraction of one daily run, so tracking them
  // needs a paid key. `pricing` is the paid Standard rate. Each is listed as "Stable" under its plain id, which
  // Google does not promise is immutable. All think by default and thinking counts against the output cap
  // (https://aistudio.google.com/docs/thinking).
  {
    id: 'google/gemini-helium',
    provider: 'google',
    apiModel: 'gemini-helium',
    name: 'Gemini Helium',
    vendor: 'Google',
    pinned: false,
    pricing: price(1.5, 7.5, GOOGLE_PRICING),
  },
  {
    id: 'google/gemini-4-hydrogen',
    provider: 'google',
    apiModel: 'gemini-4-hydrogen',
    name: 'Gemini Hydrogen',
    vendor: 'Google',
    pinned: false,
    pricing: price(1.5, 7.5, GOOGLE_PRICING),
  },
  // Both Flash prices are "through December 31, 2026"; the page lists $1.50 / $7.50 "starting January 1, 2027".
  {
    id: 'google/gemini-3.8-flash',
    provider: 'google',
    apiModel: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    vendor: 'Google',
    pinned: false,
    pricing: price(0.75, 3.75, GOOGLE_PRICING),
  },
  // "a previous-generation Flash model that remains available for production use".
  {
    id: 'google/gemini-3.6-flash',
    provider: 'google',
    apiModel: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    vendor: 'Google',
    pinned: false,
    pricing: price(0.75, 3.75, GOOGLE_PRICING),
  },
  // https://docs.grok.com/docs/models: "<modelname> is aliased to the latest stable version". Price is the rate under 200K prompt tokens.
  {
    id: 'xai/grok-4.7',
    provider: 'xai',
    apiModel: 'grok-4.7',
    name: 'Grok 4.7',
    vendor: 'xAI',
    pinned: false,
    pricing: price(2, 6, 'https://docs.grok.com/docs/models'),
  },
  // https://docs.mistral.ai/models/mistral-large-4-0: versioned id (v26.10); Mistral does not state it is immutable.
  // mistral.ai/pricing's FAQ quotes "$0.5 in / $1.5 out" for an unversioned "Mistral Large" as an example;
  // the docs pricing table and model page both list $0.70 / $2.10 for Mistral Large 4.
  {
    id: 'mistral/mistral-large-4-0',
    provider: 'mistral',
    apiModel: 'mistral-large-4-0',
    name: 'Mistral Large 4',
    vendor: 'Mistral AI',
    pinned: false,
    pricing: price(0.7, 2.1, 'https://docs.mistral.ai/inference/pricing'),
  },
  // https://api-docs.deepseek.com/quick_start/pricing: moving alias (now DeepSeek-V4.1-Flash-1214). Its price
  // differs between peak and off-peak hours, so there is no single list price to show.
  {
    id: 'deepseek/deepseek-flash',
    provider: 'deepseek',
    apiModel: 'deepseek-flash',
    name: 'DeepSeek Flash',
    vendor: 'DeepSeek',
    pinned: false,
    pricing: null,
  },

  // Open-weight models as a host serves them. `vendor` is who trained the model; the name carries the host,
  // because the result describes that host's serving of it. Several reason before answering: both hosts document
  // that text as a separate field, which the adapter does not read, and its tokens count against the output cap.

  // Groq lists both as Production and the only chat models open to non-enterprise accounts besides one Preview
  // model. It does not call an id a fixed snapshot: https://console.groq.com/docs/deprecations says it "may
  // implement an automatic upgrade to the recommended replacement". The free plan allows 100 requests a day
  // per model (https://console.groq.com/docs/rate-limits), fewer than one daily run, so this needs a paid plan.
  {
    id: 'groq/gpt-oss-120b',
    provider: 'groq',
    apiModel: 'openai/gpt-oss-120b',
    name: 'GPT OSS 120B on Groq',
    vendor: 'OpenAI',
    pinned: false,
    pricing: price(0.33, 0.71, GROQ_MODELS),
  },
  {
    id: 'groq/gpt-oss-20b',
    provider: 'groq',
    apiModel: 'openai/gpt-oss-20b',
    name: 'GPT OSS 20B on Groq',
    vendor: 'OpenAI',
    pinned: false,
    pricing: price(0.17, 0.36, GROQ_MODELS),
  },

  // Together AI's terms (https://www.together.ai/terms-of-service, section 4.3(c), updated 2026-05-19) forbid
  // using the service to "engage in competitive analysis or benchmarking". The owner chose to track these
  // anyway on 2026-12-20; see DEPLOY.md before adding a Together key.
  // No id is a fixed snapshot: https://docs.together.ai/docs/deprecations says an id "redirects to the upgraded
  // version after a 3-day notice". Quantization is the one the models page lists on the date above.

  // MIT-licensed weights, served at FP4. "1214" is the release date, and it is the release DeepSeek's own
  // `deepseek-flash` alias points at today, so this row and that one compare two hosts of one model.
  {
    id: 'together/deepseek-v4.1-flash-1214',
    provider: 'together',
    apiModel: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
    name: 'DeepSeek V4.1 Flash 1214 on Together',
    vendor: 'DeepSeek',
    pinned: false,
    pricing: price(0.24, 0.96, TOGETHER_MODELS),
  },
  // https://www.together.ai/models/glm-5-3-flash: "weights publicly available". Served at FP4.
  {
    id: 'together/glm-5.3-flash',
    provider: 'together',
    apiModel: 'zai-org/GLM-5.3-Flash',
    name: 'GLM-5.3 Flash on Together',
    vendor: 'Z.ai',
    pinned: false,
    pricing: price(0.15, 0.5, TOGETHER_MODELS),
  },
  // https://www.together.ai/models/muse-glimmer: "a 30B dense model released under Apache 2.0". Served at FP8.
  {
    id: 'together/muse-glimmer-30b',
    provider: 'together',
    apiModel: 'meta-models/Muse-Glimmer-30B',
    name: 'Muse Glimmer 30B on Together',
    vendor: 'Meta',
    pinned: false,
    pricing: price(0.35, 1.5, TOGETHER_MODELS),
  },

  // On Cloudflare Workers AI but not tracked: added to the five tracked there, it would not fit in the free 10,000
  // Neurons a day.
  {
    id: 'cloudflare/gpt-oss-120b',
    provider: 'cloudflare',
    apiModel: '@cf/openai/gpt-oss-120b',
    name: 'GPT OSS 120B on Cloudflare',
    vendor: 'OpenAI',
    pinned: false,
    pricing: priceDec24(0.35, 0.75, CLOUDFLARE_PRICING),
  },

  // Reached through Kilo's gateway like Nemotron 3.5 Super VL. Not tracked: one Nemotron model is enough, and each
  // tracked model spends the account's unpublished free allowance.
  {
    id: 'kilo/nemotron-3.5-lightning',
    provider: 'kilo',
    apiModel: 'nvidia/nemotron-3.5-lightning:free',
    requestsPerMinute: 1.5,
    name: 'Nemotron 3.5 Lightning via Kilo',
    vendor: 'NVIDIA',
    pinned: false,
    pricing: priceDec24(0, 0, 'https://api.kilo.ai/api/gateway/models'),
  },
];

const demo = (apiModel: string, name: string, vendor: string, inputPerMTok: number, outputPerMTok: number): ModelSpec => ({
  id: `mock/${apiModel}`,
  provider: 'mock',
  apiModel,
  name,
  vendor,
  pinned: false,
  // Made-up prices so the cost charts have something to draw; never shown as real.
  pricing: { inputPerMTok, outputPerMTok, asOf: AS_OF, source: '' },
  simulated: true,
});

/** Simulated models served by the mock provider (`src/core/providers/mock.ts`), one per state the site must show. */
export const DEMO_MODELS: ModelSpec[] = [
  demo('halcyon-2', 'Halcyon 2', 'Halcyon Labs (fictional)', 1, 4),
  demo('meridian-pro', 'Meridian Pro', 'Meridian AI (fictional)', 3, 15),
  demo('corvid-fast', 'Corvid Fast', 'Corvid Systems (fictional)', 0.2, 0.8),
  demo('basalt-large', 'Basalt Large', 'Basalt Research (fictional)', 5, 20),
  demo('wren-mini', 'Wren Mini', 'Wren Intelligence (fictional)', 0.15, 0.6),
  demo('quill-latest', 'Quill Latest', 'Quill Works (fictional)', 2, 8),
  demo('tern-flash', 'Tern Flash', 'Tern Compute (fictional)', 0.3, 1.2),
];

/** Cost of one call in USD, or null when the price or a token count is unknown. */
export function costUsd(pricing: Pricing | null, inputTokens: number | null, outputTokens: number | null): number | null {
  if (!pricing || inputTokens === null || outputTokens === null) return null;
  return (inputTokens * pricing.inputPerMTok + outputTokens * pricing.outputPerMTok) / 1_000_000;
}
