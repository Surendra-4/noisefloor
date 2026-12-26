'use client';

import { useLinkStatus } from 'next/link';
import styles from './LinkPending.module.css';

/**
 * A small working ring beside a link's words while the page it leads to loads. It waits a moment first, so a
 * fast navigation never shows it. Render it as the last thing inside a <Link>, right after the words; it
 * takes no room, so nothing moves when it appears.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return <span className={styles.mark} data-pending={pending ? '' : undefined} aria-hidden="true" />;
}
