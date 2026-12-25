import type { MetadataRoute } from 'next';
import { site } from '@/config/site';

/**
 * Only the operator endpoint is disallowed. The sign-in and account pages stay crawlable on purpose: they
 * carry `noindex` (or redirect to a page that does), and a crawler only sees that tag if it may fetch the
 * page. A disallowed URL that other pages link to can still be listed in results, with no description.
 */
const PRIVATE = ['/api/revalidate'];

/**
 * Search and answer-engine crawlers, named so the intent is explicit: these surface and cite pages.
 * Tokens as published by each operator (checked 2026-12-20):
 * - OpenAI: OAI-SearchBot (ChatGPT search), ChatGPT-User (user-initiated fetches)
 * - Anthropic: Claude-SearchBot (search quality), Claude-User (user-initiated fetches)
 * - Perplexity: PerplexityBot (search), Perplexity-User (user-initiated fetches)
 * - Apple: Applebot (Spotlight, Siri, Safari)
 * - Meta: meta-webindexer (AI search)
 * - Google and Microsoft search: Googlebot, Bingbot
 * Training crawlers and controls (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot,
 * meta-externalagent) fall under `*` and are allowed: whether to opt out of training is the owner's call.
 */
const SEARCH_AND_CITATION = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Applebot',
  'meta-webindexer',
  'Googlebot',
  'Bingbot',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // A crawler that matches a named group ignores `*`, so the named group repeats the same rules.
      { userAgent: SEARCH_AND_CITATION, allow: '/', disallow: PRIVATE },
      { userAgent: '*', allow: '/', disallow: PRIVATE },
    ],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
