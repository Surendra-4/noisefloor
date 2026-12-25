'use client';

import { useState } from 'react';
import { Button } from '../Button';
import { Input } from '../Form';
import { CheckIcon } from '../icons';
import styles from './CopyLink.module.css';

/** A permalink in a read-only field (selectable without JavaScript) with a copy button. */
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused (permissions, insecure origin): the field stays selectable.
    }
  };
  return (
    <div className={styles.row}>
      <label htmlFor="permalink" className={styles.label}>
        Permalink
      </label>
      <Input id="permalink" className={styles.field} value={url} readOnly onFocus={(e) => e.currentTarget.select()} />
      <Button variant="quiet" onClick={copy} icon={copied ? <CheckIcon size={16} /> : undefined}>
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <span className="visually-hidden" aria-live="polite">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}
