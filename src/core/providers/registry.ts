/**
 * Providers a model can be called through. Base URLs and compatibility checked 2026-12-20 against:
 * - openai: https://developers.openai.com/api/reference/resources/chat
 * - anthropic: https://platform.claude.com/docs/en/build-with-claude/streaming, https://platform.claude.com/docs/en/get-api-key
 * - google: https://aistudio.google.com/api-reference/generate-content/stream-generate-content, https://aistudio.google.com/docs/api-key
 * - openrouter: https://openrouter.ai/docs/quickstart, https://openrouter.ai/docs/api/reference/streaming
 * - xai: https://docs.grok.com/developers/quickstart (docs.x.ai redirects there; the API host is now api.grok.com)
 * - mistral: https://docs.mistral.ai/api/endpoint/chat
 * - deepseek: https://api-docs.deepseek.com/, https://api-docs.deepseek.com/api/create-chat-completion
 * - groq: https://console.groq.com/docs/openai
 * - together: https://docs.together.ai/docs/openai-api-compatibility
 * The Mistral and DeepSeek key URLs point at their consoles: the exact keys page could not be confirmed.
 */
import type { ProviderId } from '@/core/types';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  wire: 'openai-chat' | 'anthropic-messages' | 'google-generative' | 'mock';
  /** Fixed per provider: users pick from this list and never supply a URL, which removes an SSRF surface. */
  baseUrl: string;
  /** Env var holding the key for the public runner. */
  apiKeyEnv: string;
  /** Where a user creates a key. */
  keysUrl: string;
  /**
   * The API answers without a key, so only the public runner uses it. If `apiKeyEnv` names a variable and it
   * is set, the runner sends that key anyway (a provider may count a signed-in caller separately).
   */
  anonymous?: true;
  /** Env var holding the account id that `baseUrl` carries as `{account}`. */
  accountEnv?: string;
  /** Only the public runner calls it: users are not offered it for their own keys. */
  runnerOnly?: true;
}

type Env = Record<string, string | undefined>;

/** Env vars the public runner needs for a provider; none when its API takes no key. */
export const runnerEnv = (info: ProviderInfo): string[] => (info.anonymous ? [] : [info.apiKeyEnv, ...(info.accountEnv ? [info.accountEnv] : [])]);

/** The public runner's key for a provider: '' when the API takes none, undefined when something it needs is not set. */
export function runnerKey(info: ProviderInfo, env: Env = process.env): string | undefined {
  if (info.anonymous) return (info.apiKeyEnv && env[info.apiKeyEnv]?.trim()) || '';
  return runnerEnv(info).every((name) => env[name]?.trim()) ? env[info.apiKeyEnv]!.trim() : undefined;
}

/** `baseUrl` with the account id filled in, for a provider whose URL carries one. */
export function baseUrlOf(info: ProviderInfo, env: Env = process.env): string {
  return info.accountEnv ? info.baseUrl.replace('{account}', encodeURIComponent(env[info.accountEnv]?.trim() ?? '')) : info.baseUrl;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    wire: 'openai-chat',
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    keysUrl: 'https://platform.openai.com/api-keys',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    wire: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    keysUrl: 'https://platform.claude.com/keys/api-keys',
  },
  google: {
    id: 'google',
    label: 'Google Gemini',
    wire: 'google-generative',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKeyEnv: 'GEMINI_API_KEY',
    keysUrl: 'https://aistudio.google.com/apikey',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    wire: 'openai-chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    keysUrl: 'https://openrouter.ai/keys',
  },
  xai: {
    id: 'xai',
    label: 'xAI',
    wire: 'openai-chat',
    baseUrl: 'https://api.grok.com/v1',
    apiKeyEnv: 'XAI_API_KEY',
    keysUrl: 'https://console.x.ai/team/default/api-keys',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI',
    wire: 'openai-chat',
    baseUrl: 'https://api.mistral.ai/v1',
    apiKeyEnv: 'MISTRAL_API_KEY',
    keysUrl: 'https://console.mistral.ai',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    wire: 'openai-chat',
    baseUrl: 'https://api.deepseek.com',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    keysUrl: 'https://platform.deepseek.com',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    wire: 'openai-chat',
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    keysUrl: 'https://console.groq.com/keys',
  },
  together: {
    id: 'together',
    label: 'Together AI',
    wire: 'openai-chat',
    baseUrl: 'https://api.together.ai/v1',
    apiKeyEnv: 'TOGETHER_API_KEY',
    keysUrl: 'https://api.together.ai/settings/projects/~current/api-keys',
  },
  // Anonymous access is limited per IP address and per model. On 2026-12-24 its `x-ratelimit-limit-*` headers
  // showed 2 requests a minute for Qwen3.8-27B and one request a year for every other chat model.
  ovh: {
    id: 'ovh',
    label: 'OVHcloud AI Endpoints',
    wire: 'openai-chat',
    baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1',
    apiKeyEnv: '',
    keysUrl: '',
    anonymous: true,
  },
  // Kilo's gateway answers for its free models without a key (https://kilo.ai/docs/gateway/authentication). The free
  // models share one request allowance, counted per IP address, or per account when a key is sent.
  kilo: {
    id: 'kilo',
    label: 'Kilo AI Gateway',
    wire: 'openai-chat',
    baseUrl: 'https://api.kilo.ai/api/gateway',
    apiKeyEnv: 'KILO_API_KEY',
    keysUrl: 'https://kilo.ai/gateway',
    anonymous: true,
  },
  // The OpenAI-compatible endpoint of Workers AI. The URL carries the account id, so it serves the public runner only.
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    wire: 'openai-chat',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1',
    apiKeyEnv: 'CLOUDFLARE_API_TOKEN',
    keysUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    accountEnv: 'CLOUDFLARE_ACCOUNT_ID',
    runnerOnly: true,
  },
  zai: {
    id: 'zai',
    label: 'Z.ai',
    wire: 'openai-chat',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    apiKeyEnv: 'ZAI_API_KEY',
    keysUrl: 'https://z.ai/manage-apikey/apikey-list',
  },
  mock: {
    id: 'mock',
    label: 'Simulated',
    wire: 'mock',
    baseUrl: '',
    apiKeyEnv: '',
    keysUrl: '',
  },
};
