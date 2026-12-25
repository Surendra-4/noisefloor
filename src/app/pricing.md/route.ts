import { site } from '@/config/site';
import { PAGE_DATES } from '@/content/dates';
import { PLAN_ROWS } from '@/content/pricing';

/** GET /pricing.md: the pricing page's facts as plain Markdown, for agents and scripts. */
export function GET() {
  const body = `# ${site.name} pricing

${site.name} is in a free beta. There is one plan. Paid plans and prices have not been decided.

Last updated: ${PAGE_DATES.pricing.updated}

## Beta
- Price: $0 during the beta. No card required.
- Billing: you bring your own model API key; your provider bills you for your monitors' API calls at its own rates.
- Calls per day: prompts × samples per prompt × runs per day (24 when hourly, 1 when daily).
${PLAN_ROWS.map(([label, value]) => `- ${label}: ${value}`).join('\n')}
- Features: private monitors on your own prompts, deterministic checks, the same change detector as the public results, alerts by email, Slack or webhook.

## Public results and data
- Price: free, no account needed.
- Includes: the models page, every change page, the JSON API (${site.url}/api/v1/models, ${site.url}/api/v1/changes) and the change feed (${site.url}/changes.xml).

## Links
- Pricing page: ${site.url}/pricing
- Docs: ${site.url}/docs
- Create account: ${site.url}/signup
`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // The HTML page is the one to index; this file repeats its facts for agents and scripts.
      Link: `<${site.url}/pricing>; rel="canonical"`,
    },
  });
}
