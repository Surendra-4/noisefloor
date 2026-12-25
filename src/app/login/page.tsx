import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { site } from '@/config/site';
import { Callout } from '@/components/Callout';
import { AuthShell } from '@/components/app/AuthShell';
import { CredentialsForm } from '@/components/app/CredentialsForm';
import { SESSION_ENDED_NOTICE, SESSION_ENDED_QUERY } from '@/server/auth/action-user';
import { getCurrentUser, safeNext } from '@/server/auth/current-user';
import { PASSWORD_MIN } from '@/server/auth/password';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  // Validated once: the form returns here after signing in, and the link to sign-up carries it on (the
  // session flag does not: it explains this visit only).
  const next = safeNext(params.next);
  const sessionEnded = params[SESSION_ENDED_QUERY.name] === SESSION_ENDED_QUERY.value;
  return (
    <AuthShell
      title="Sign in"
      description={`Your monitors, keys and alert channels on ${site.name}.`}
      footer={
        <>
          <p>
            New here?{' '}
            <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'} className="link-standalone">
              Create account
            </Link>
          </p>
          <p>
            <Link href="/forgot-password" className="link-standalone">Forgot your password?</Link>
          </p>
        </>
      }
    >
      {sessionEnded ? (
        <Callout variant="notice" size="sm" word="Signed out" as="div" role="status">
          <p>{SESSION_ENDED_NOTICE}</p>
        </Callout>
      ) : null}
      <LoginGate next={next} />
    </AuthShell>
  );
}

async function LoginGate({ next }: { next: string | null }) {
  if (await getCurrentUser()) redirect(next ?? '/monitors');
  return <CredentialsForm mode="login" next={next} passwordMin={PASSWORD_MIN} />;
}
