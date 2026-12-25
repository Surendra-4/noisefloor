/**
 * Publication and last-review dates of the reading pages (YYYY-MM-DD). Change `updated` when a page's
 * substance changes; the sitemap, JSON-LD and the "last updated" line all read from here. The guides index
 * shows its newest guide's date.
 */
export const PAGE_DATES = {
  methodology: { published: '2026-12-20', updated: '2026-12-25' },
  guideChatgpt: { published: '2026-12-20', updated: '2026-12-25' },
  faq: { published: '2026-12-20', updated: '2026-12-25' },
  docs: { published: '2026-12-20', updated: '2026-12-25' },
  pricing: { published: '2026-12-20', updated: '2026-12-25' },
} as const;
