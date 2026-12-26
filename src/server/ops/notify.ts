import 'server-only';
import { site } from '@/config/site';
import { log } from '@/server/log';
import { safeErrorSummary } from '@/server/safe-error';

const TIMEOUT_MS = 3_000;
const MAX_LENGTH = 600;

/**
 * Mentions and labelled links need `<`, `>` or `@` in every chat service that takes this payload
 * (Slack `<!channel>`, `<@U1>`, `<https://x|label>`; Mattermost also `@channel`), so those become
 * look-alikes. A one-for-one swap, unlike `&lt;`, also reads the same in services that do not decode entities.
 */
const LOOK_ALIKE: Record<string, string> = { '<': '‹', '>': '›', '@': '＠' };
const inert = (text: string) => text.replace(/[<>@]/g, (c) => LOOK_ALIKE[c]).slice(0, MAX_LENGTH);

/** Which site is speaking: staging and production can share one webhook. */
const SENDER = `${site.name} (${site.url.replace(/^https?:\/\//, '')})`;

/**
 * Posts one message to the owner's chat webhook, when `OPS_WEBHOOK_URL` is set. Never throws: a
 * message that cannot be sent is logged. The URL is the owner's own setting, so the guards in
 * `net.ts` against user-supplied URLs do not apply; it is a secret and is never logged.
 */
export async function notifyOps(text: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const url = process.env.OPS_WEBHOOK_URL;
  if (!url) return;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: inert(`${SENDER}: ${text}`) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    if (!res.ok) log.warn('ops_notification_failed', { status: res.status });
  } catch (err) {
    log.warn('ops_notification_failed', { error: safeErrorSummary(err) });
  }
}
