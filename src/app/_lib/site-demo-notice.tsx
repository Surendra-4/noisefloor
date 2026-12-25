import { Callout } from '@/components/Callout';
import { SimulatedTag } from '@/components/SimulatedTag';
import { loadSiteSummary } from './data';
import styles from './site-demo-notice.module.css';

/** The site-wide simulated-data notice, shown only while a simulated model is tracked: the small callout. */
export async function SiteDemoNotice() {
  const summary = await loadSiteSummary();
  if (!summary.models.some((m) => m.simulated)) return null;
  return (
    <aside className="page" aria-label="Demo data notice">
      <Callout variant="notice" size="sm" as="div" className={styles.notice}>
        <p>
          Models marked <SimulatedTag /> are demo data from a test provider, not measurements of any real model.
        </p>
      </Callout>
    </aside>
  );
}
