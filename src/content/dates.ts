/**
 * Publication and last-review dates of the reading pages (YYYY-MM-DD). Change `updated` when a page's
 * substance changes; the sitemap, JSON-LD and the "last updated" line all read from here. The guides index
 * shows its newest guide's date.
 */
export const PAGE_DATES = {
  methodology: { published: '2026-12-25', updated: '2026-12-25' },
  guideChatgpt: { published: '2026-12-25', updated: '2026-12-25' },
  faq: { published: '2026-12-25', updated: '2026-12-25' },
  docs: { published: '2026-12-25', updated: '2026-12-25' },
  pricing: { published: '2026-12-25', updated: '2026-12-25' },
  about: { published: '2026-12-25', updated: '2026-12-25' },
  privateMonitors: { published: '2026-12-25', updated: '2026-12-25' },
  glossary: { published: '2026-12-25', updated: '2026-12-25' },
  guideDetect: { published: '2026-12-25', updated: '2026-12-25' },
  guideAliases: { published: '2026-12-25', updated: '2026-12-25' },
  guideSampleSize: { published: '2026-12-25', updated: '2026-12-25' },
} as const;

/** The keys above that are guides. The guides index and the sitemap show the latest `updated` among them. */
export const GUIDE_DATE_KEYS = ['guideChatgpt', 'guideDetect', 'guideAliases', 'guideSampleSize'] as const;

/** The most recent `updated` among the guides (YYYY-MM-DD); ISO dates compare as strings. */
export function newestGuideUpdate(): string {
  return GUIDE_DATE_KEYS.map((k) => PAGE_DATES[k].updated).reduce((a, b) => (b > a ? b : a));
}
