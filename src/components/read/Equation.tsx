import type { ReactNode } from 'react';
import styles from './Equation.module.css';

/**
 * A displayed equation in MathML with a plain-words reading under it, so the meaning survives a
 * renderer that draws MathML poorly. Pass several parts as an array: each is its own <math> block and
 * they wrap onto separate lines on a narrow screen instead of scrolling. `label` names the whole.
 */
export function Equation({ label, math, children }: { label: string; math: ReactNode | ReactNode[]; children?: ReactNode }) {
  const parts = Array.isArray(math) ? math : [math];
  return (
    <figure className={styles.equation} role="group" aria-label={label}>
      <div className={styles.frame}>
        {parts.map((part, i) => (
          <math key={i} display="block">
            {part}
          </math>
        ))}
      </div>
      {children ? <figcaption>{children}</figcaption> : null}
    </figure>
  );
}
