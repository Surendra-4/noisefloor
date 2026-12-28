import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Callout } from '@/components/Callout';
import { AuthShell } from '@/components/app/AuthShell';
import { isEmailConfigured } from '@/server/email';
import { ForgotPasswordForm } from './ForgotPasswordForm';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      footer={
        <p>
          Remembered it? <Link href="/login" className="link-standalone">Sign in</Link>
        </p>
      }
    >
      <ResetRequest />
    </AuthShell>
  );
}

async function ResetRequest() {
  // Email settings are read at request time, so a deployment that adds them later needs no rebuild.
  await connection();
  if (isEmailConfigured()) return <ForgotPasswordForm />;
  return (
    <Callout variant="notice" size="sm" as="div">
      <p>
        Password reset is unavailable on this installation because it has no email service set up. If you are still signed
        in somewhere, you can change your password on your <Link href="/account#password">account page</Link>. Until the
        site can send email there is no other way back into an account; you can{' '}
        <Link href="/signup">create a new account</Link> with another address.
      </p>
    </Callout>
  );
}
