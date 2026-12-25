import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout } from '@/components/Callout';
import { AuthShell } from '@/components/app/AuthShell';
import { VerifyEmailForm } from './VerifyEmailForm';

export const metadata: Metadata = { title: 'Confirm your email', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

/** Never spends the token on load: mail scanners fetch links, so the visitor presses the button. */
export default function VerifyEmailPage({ searchParams }: PageProps<'/verify-email'>) {
  return (
    <AuthShell
      title="Confirm your email"
      footer={
        <>
          <p>
            Already confirmed? <Link href="/login" className="link-standalone">Sign in</Link>
          </p>
          <p>
            <Link href="/forgot-password" className="link-standalone">Forgot your password?</Link>
          </p>
        </>
      }
    >
      <VerifyBody searchParams={searchParams} />
    </AuthShell>
  );
}

async function VerifyBody({ searchParams }: Pick<PageProps<'/verify-email'>, 'searchParams'>) {
  const { token } = await searchParams;
  if (typeof token !== 'string' || !token) {
    return (
      <Callout variant="changed" word="Problem" size="sm" as="div">
        <p>
          This page needs the link from your confirmation email, and the address you opened has no token in it. Open the
          link from the email again, or <Link href="/login">sign in</Link> and we will send a new one.
        </p>
      </Callout>
    );
  }
  return <VerifyEmailForm token={token} />;
}
