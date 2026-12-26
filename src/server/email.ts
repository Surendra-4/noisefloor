import 'server-only';
import { site } from '@/config/site';

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export interface Email {
  to: string;
  subject: string;
  /** Plain text. Blank lines separate paragraphs; bare URLs become links in the HTML part. */
  text: string;
}

/** Sends through Resend's REST API (POST /emails). Throws if email is not configured or Resend refuses. */
export async function sendEmail({ to, subject, text }: Email, fetchImpl: typeof fetch = fetch): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('Email is not configured: set RESEND_API_KEY and EMAIL_FROM.');
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      // One line: a monitor or model name in the subject can carry a line break.
      subject: subject.replace(/\s+/g, ' '),
      text,
      html: textToHtml(text),
      ...(site.contactEmail && { reply_to: site.contactEmail }),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const err = new Error(`Resend returned HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    // The logs show an error's name and never its message, which here can quote an address (see safeErrorSummary).
    err.name = `ResendHttp${res.status}`;
    throw err;
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The minimal HTML alternative: the same text, paragraphs and links only. */
function textToHtml(text: string): string {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/https?:\/\/\S+/g, (u) => `<a href="${u}" style="color:#2563EB">${u}</a>`).replace(/\n/g, '<br>')}</p>`);
  return `<!doctype html><html><body style="font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6;color:#0F172A">${paragraphs.join('')}</body></html>`;
}
