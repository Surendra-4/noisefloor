'use client';

import { useEffect } from 'react';
import { Button, LinkButton } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import styles from './status-page.module.css';

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="page">
      <PageHeader
        title="This page failed to load"
        description="Something went wrong on our side while building this page. Try again, or go to the home page."
      />
      <div className={styles.actions}>
        <Button onClick={() => retry()}>Try again</Button>
        <LinkButton href="/" variant="secondary">
          Go to the home page
        </LinkButton>
      </div>
    </div>
  );
}
