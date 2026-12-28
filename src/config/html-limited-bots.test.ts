import { describe, expect, it } from 'vitest';
// Next.js's own list. An internal path: it has moved before, and this test is the place that should notice.
import { HTML_LIMITED_BOT_UA_RE } from 'next/dist/shared/lib/router/utils/html-bots';
import nextConfig from '../../next.config';

/** The setting under test: next.config.ts explains it. */
const HTML_LIMITED_BOTS = nextConfig.htmlLimitedBots as RegExp;
/** The entries of Next.js's list that are left out, as they are written there. */
const LEFT_OUT = ['[\\w-]-Google', 'Google-[\\w-]', 'Chrome-Lighthouse'];

describe('HTML_LIMITED_BOTS', () => {
  it("is Next.js's list without Lighthouse and Google's tools, in the same order", () => {
    const theirs = HTML_LIMITED_BOT_UA_RE.source.split('|');
    for (const entry of LEFT_OUT) expect(theirs).toContain(entry);
    expect(HTML_LIMITED_BOTS.source.split('|')).toEqual(theirs.filter((entry) => !LEFT_OUT.includes(entry)));
    expect(HTML_LIMITED_BOTS.flags).toBe(HTML_LIMITED_BOT_UA_RE.flags);
  });

  const phone = 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36';

  it.each([
    ['PageSpeed and Lighthouse', `${phone} Chrome-Lighthouse`],
    ["Google's inspection tool", 'Mozilla/5.0 (compatible; Google-InspectionTool/1.0)'],
    ["Google's ads crawler", 'AdsBot-Google (+http://www.google.com/adsbot.html)'],
    ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
    ['a browser', phone],
  ])('does not match %s, which runs scripts', (name, userAgent) => {
    expect(HTML_LIMITED_BOTS.test(userAgent), name).toBe(false);
  });

  it.each([
    ['Slack', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'],
    ['X', 'Twitterbot/1.0'],
    ['Facebook', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'],
    ['LinkedIn', 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)'],
    ['Discord', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'],
    ['WhatsApp', 'WhatsApp/2.23.20.0'],
    ['Bing', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'],
  ])('still matches %s, a fetcher that reads only the first HTML', (name, userAgent) => {
    expect(HTML_LIMITED_BOTS.test(userAgent), name).toBe(true);
  });
});
