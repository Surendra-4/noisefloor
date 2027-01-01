/**
 * Sends the owner one Telegram message about today's daily run: valid answers, models short of a
 * full day, changes flagged and the day's API cost. Does nothing unless `TELEGRAM_BOT_TOKEN` and
 * `TELEGRAM_CHAT_ID` are set. Never fails the job: a message that cannot be sent is a warning.
 *
 *   pnpm run:summary --outcome success
 */
import { parseArgs } from 'node:util';
import { getDb } from '../src/db/client';
import { formatRunSummary, readRunSummary, sendTelegram } from '../src/server/ops/run-summary';
import { safeErrorSummary } from '../src/server/safe-error';

const { values } = parseArgs({ options: { outcome: { type: 'string' }, day: { type: 'string' } } });

if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
  console.log('No Telegram settings, so no summary is sent.');
} else {
  try {
    const day = values.day ?? new Date().toISOString().slice(0, 10);
    const summary = await readRunSummary(getDb(), day, values.outcome ?? 'finished');
    const sent = await sendTelegram(formatRunSummary(summary));
    console.log(sent ? 'Summary sent.' : 'Telegram did not accept the summary.');
  } catch (error) {
    console.warn(`Summary not sent: ${safeErrorSummary(error)}`);
  }
}
