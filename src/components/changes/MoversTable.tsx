import type { ItemMover } from '@/db/read-models';
import { CATEGORIES, type Category } from '@/core/suite/categories';
import { DataTable } from '../DataTable';
import { formatCount, formatPercent, formatPoints } from '../format';
import { QuestionCell } from '../models/ItemsTable';
import styles from './MoversTable.module.css';

export type MoverRow = ItemMover & { category: string | null; prompt: string | null };

/** The questions whose pass (or refusal) share moved most across the change, with their counts. */
export function MoversTable({ movers, rateLabel }: { movers: MoverRow[]; /** "Pass rate" or "Refusal rate". */ rateLabel: string }) {
  return (
    <DataTable caption="Questions that moved most" hideCaption>
      <thead>
        <tr>
          <th scope="col">Question</th>
          <th scope="col" className={styles.category}>
            Category
          </th>
          <th scope="col" data-num className={styles.rateHead}>
            {/* "Before" on phones so the counts fit; the full name stays for screen readers. */}
            <span className={styles.long}>{rateLabel} before</span>
            <span className={styles.short} aria-hidden="true">
              Before
            </span>
          </th>
          <th scope="col" data-num>
            After
          </th>
          <th scope="col" data-num className={styles.deltaCol}>
            Change
          </th>
        </tr>
      </thead>
      <tbody>
        {movers.map((m) => (
          <tr key={m.itemId}>
            <th scope="row" className={styles.item}>
              <QuestionCell id={m.itemId} prompt={m.prompt} />
              {/* Phones: the change sits under the question, since its own column is dropped there to fit. */}
              <span className={styles.deltaInline}>
                {formatPoints(m.delta)} <span className={styles.deltaWord}>change</span>
              </span>
            </th>
            <td className={styles.category}>{m.category ? (CATEGORIES[m.category as Category]?.label ?? m.category) : '–'}</td>
            <Counts counts={m.before} />
            <Counts counts={m.after} />
            <td data-num className={styles.deltaCol}>
              <span data-main>{formatPoints(m.delta)}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

function Counts({ counts }: { counts: { n: number; k: number } }) {
  return (
    <td data-num>
      {formatPercent(counts.n > 0 ? counts.k / counts.n : null, 0)}
      <span data-sub>
        {formatCount(counts.k)} of {formatCount(counts.n)}
      </span>
    </td>
  );
}
