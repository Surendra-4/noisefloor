import type { Check } from '@/core/suite/checks';
import { describeCheck } from './checks';
import styles from './ItemExample.module.css';

/** One public question as it is sent and graded: its id, the exact prompt text and its checks in words. */
export function ItemExample({ id, prompt, system, checks }: { id: string; prompt: string; system?: string; checks: readonly Check[] }) {
  return (
    <figure className={styles.item}>
      <figcaption className={styles.head}>{id}</figcaption>
      <dl className={styles.body}>
        {system ? (
          <>
            <dt>System prompt</dt>
            <dd>
              <pre className={styles.text}>{system}</pre>
            </dd>
          </>
        ) : null}
        <dt>Question</dt>
        <dd>
          <pre className={styles.text}>{prompt}</pre>
        </dd>
        <dt>Passes when</dt>
        <dd>
          <ul className={styles.checks}>
            {checks.map((c, i) => (
              <li key={i}>{describeCheck(c)}</li>
            ))}
          </ul>
        </dd>
      </dl>
    </figure>
  );
}
