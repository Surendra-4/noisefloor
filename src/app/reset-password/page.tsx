import type { Metadata } from 'next';
import Link from 'next/link';
import { io } from 'next/cache';
import { getDb } from '@/db/client';
import { Callout } from '@/components/Callout';
import { AuthShell } from '@/components/app/AuthShell';
import { resetLinkAccount } from '@/server/auth/flows';
import { PASSWORD_MIN } from '@/server/auth/password';
import { ResetPasswordForm } from './ResetPasswordForm';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default function ResetPasswordPage({ searchParams }: PageProps<'/reset-password'>) {
  return (
    <AuthShell
      title="Choose a new password"
      footer={
        <p>
          <Link href="/login" className="link-standalone">Back to sign in</Link>
        </p>
      }
    >
      <ResetBody searchParams={searchParams} />
    </AuthShell>
  );
}

async function ResetBody({ searchParams }: Pick<PageProps<'/reset-password'>, 'searchParams'>) {
  const { token } = await searchParams;
  if (typeof token !== 'string' || !token) {
    return (
      <Callout variant="changed" word="Problem" size="sm" as="div">
        <p>
          This page needs the link from your password-reset email, and the address you opened has no token in it. Open the
          link from the email again, or <Link href="/forgot-password">request a new one</Link>.
        </p>
      </Callout>
    );
  }
  // The token's expiry is compared with the clock; `io()` marks that read as request-time.
  await io();
  const account = await resetLinkAccount(getDb(), token);
  if (!account) {
    return (
      <Callout variant="changed" word="Problem" size="sm" as="div">
        <p>
          This reset link is invalid, expired or already used. <Link href="/forgot-password">Request a new one</Link>.
        </p>
      </Callout>
    );
  }
  return (
    <>
      {/* Shown before anything is set, so someone sent another person's link can see it is not theirs. */}
      <p>
        This link resets the password for <strong>{account}</strong>. If that is not your account, close this page.
      </p>
      <ResetPasswordForm token={token} passwordMin={PASSWORD_MIN} />
    </>
  );
}
