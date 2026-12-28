import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/app/AuthShell';
import { CredentialsForm } from '@/components/app/CredentialsForm';
import { Callout } from '@/components/Callout';
import { getCurrentUser, safeNext } from '@/server/auth/current-user';
import { PASSWORD_MIN } from '@/server/auth/password';
import { isEmailConfigured } from '@/server/email';

export const metadata: Metadata = { title: 'Create account', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  // Validated once: the form returns here after sign-up, and the link to sign-in carries it on.
  const next = safeNext((await searchParams).next);
  return (
    <AuthShell
      title="Create account"
      description="Run your own prompts against the model you depend on, on your own API key, and get an alert when its behaviour changes."
      footer={
        <p>
          Already have an account?{' '}
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="link-standalone">
            Sign in
          </Link>
        </p>
      }
    >
      <SignupGate next={next} />
    </AuthShell>
  );
}

async function SignupGate({ next }: { next: string | null }) {
  if (await getCurrentUser()) redirect(next ?? '/monitors');
  return (
    <>
      <CredentialsForm mode="signup" next={next} passwordMin={PASSWORD_MIN} />
      {/* Said before the account exists: /forgot-password can only say it afterwards. */}
      {isEmailConfigured() ? null : (
        <Callout variant="notice" size="sm" as="div">
          <p>This site cannot send email, so a forgotten password cannot be reset. Keep yours in a password manager.</p>
        </Callout>
      )}
      <p>
        By creating an account you agree to the <Link href="/terms">terms of use</Link> and the{' '}
        <Link href="/privacy">privacy policy</Link>.
      </p>
    </>
  );
}
