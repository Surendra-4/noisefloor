import { AccountLink } from '@/components/site/SiteHeader';
import { getCurrentUser } from '@/server/auth/current-user';

/** The header's account link for the visitor's session. Reads cookies: render it inside <Suspense>. */
export async function SessionAccountLink() {
  return <AccountLink signedIn={(await getCurrentUser()) !== null} />;
}
