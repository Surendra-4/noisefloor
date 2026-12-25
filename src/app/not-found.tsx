import type { Metadata } from 'next';
import Link from 'next/link';
import { LinkButton } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import styles from './status-page.module.css';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="page">
      <PageHeader
        title="There is no page at this address"
        description={
          <>
            The link may be mistyped, or the page may have moved. Model pages live under{' '}
            <Link href="/models">
              <code className={styles.code}>/models</code>
            </Link>{' '}
            and flagged changes under{' '}
            <Link href="/changes">
              <code className={styles.code}>/changes</code>
            </Link>
            .
          </>
        }
      />
      <div className={styles.actions}>
        <LinkButton href="/">Go to the home page</LinkButton>
        <LinkButton href="/models" variant="secondary">
          See all models
        </LinkButton>
      </div>
    </div>
  );
}
