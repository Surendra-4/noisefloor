import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sendEmail } from './email';
import { safeErrorSummary } from './safe-error';

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', 'Noisefloor <alerts@example.com>');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

test('a refused email is logged with the HTTP status and nothing of the reply', async () => {
  // The second line looks like a stack frame, which is what the summary shows after the name.
  const reply = '{"message":"reader@example.com is not allowed\n    at quoted (reply.js:1:1)"}';
  const send = sendEmail({ to: 'reader@example.com', subject: 'Hi', text: 'Hello' }, async () => new Response(reply, { status: 422 }));
  const err = (await send.catch((e: Error) => e)) as Error;
  expect(err.name).toBe('ResendHttp422');
  expect(err.message).toBe(`Resend returned HTTP 422: ${reply}`);

  const summary = safeErrorSummary(err);
  expect(summary).toMatch(/^ResendHttp422 at .*email\.ts:\d+:\d+\)?$/);
  expect(summary).not.toMatch(/reader|not allowed|quoted|reply/);
});
