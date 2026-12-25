import Link from 'next/link';
import type { ChangeSummary } from '@/db/read-models';
import { ChangeLog } from '../changes/ChangeLog';
import { EmptyState } from '../EmptyState';
import { FeedIcon } from '../icons';
import styles from './RecordSection.module.css';

/**
 * "Latest changes": the latest shifts and alias re-points, newest first, each a link to its
 * evidence page. Pass only `kind` shift or alias; one-day anomalies live on /changes.
 */
export function RecordSection({ changes }: { changes: ChangeSummary[] }) {
  return (
    <section className="page section" data-scale="display" aria-labelledby="record-title">
      <div className="section-head">
        <h2 id="record-title" className="section-title">
          Latest changes
        </h2>
        <div className={styles.links}>
          <Link href="/changes" className="link-standalone">
            Full record, with one-day anomalies
          </Link>
          <a href="/changes.xml" className="link-standalone">
            <FeedIcon size={16} />
            Change feed
          </a>
        </div>
      </div>
      <p className="section-intro">
        The latest sustained shifts and alias re-points the detector has flagged, newest first, with the numbers behind
        them. One-day anomalies are in the full record.
      </p>

      {changes.length > 0 ? (
        <ChangeLog changes={changes} label="Latest sustained changes" />
      ) : (
        <EmptyState title="No sustained changes yet">
          When the detector flags a sustained shift or an alias re-point, it is posted here with its date, size and
          interval, and posted to the change feed the same day.
        </EmptyState>
      )}
    </section>
  );
}
