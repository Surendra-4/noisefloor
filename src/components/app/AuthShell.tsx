import type { ReactNode } from 'react';
import { Panel } from '@/components/Panel';
import { BrandMark } from '@/components/site/BrandMark';
import styles from './AuthShell.module.css';

export interface AuthShellProps {
  title: string;
  /** One sentence under the title. */
  description?: ReactNode;
  /** The form panel. */
  children: ReactNode;
  /** Links to the neighbouring auth pages, under the form. */
  footer?: ReactNode;
}

/**
 * The narrow single-task column shared by the sign-up, sign-in and email-link pages: the brand mark,
 * the title, the form, then links to the neighbouring pages, in the shared Panel (24rem of content).
 */
export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className={`page ${styles.shell}`}>
      <Panel as="div" className={styles.panel}>
        <BrandMark size={32} className={styles.mark} />
        <div className={styles.head}>
          <h1 className={styles.title}>{title}</h1>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
        <div className={styles.body}>{children}</div>
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </Panel>
    </div>
  );
}
