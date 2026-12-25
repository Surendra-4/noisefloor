import type { ItemStat } from '@/db/read-models';
import { CATEGORIES, type Category } from '@/core/suite/categories';
import { DataTable } from '../DataTable';
import { formatCount, formatDays, formatPercent, formatPlural } from '../format';
import { InlineDisclosure } from '../InlineDisclosure';
import styles from './ItemsTable.module.css';

export type ItemRow = ItemStat & { prompt: string | null };

/** Rows shown before the rest are folded away. */
const FIRST = 12;

/** The id of a question's row, so a record line's failed answer can link to `#item-<itemId>`. */
export const itemRowId = (itemId: string) => `item-${itemId}`;

/**
 * Questions with their recent results, lowest pass rate first, in the shared data table. Each question
 * opens to show its exact text. The first rows are shown; the rest sit behind "Show the other n
 * questions". Each row has the id `item-<itemId>`; the row a link points at is tinted.
 */
export function ItemsTable({ items, windowDays }: { items: ItemRow[]; windowDays: number }) {
  const rows = [...items].sort((a, b) => share(a) - share(b) || a.itemId.localeCompare(b.itemId));
  const first = rows.slice(0, FIRST);
  const rest = rows.slice(FIRST);
  return (
    <div className={styles.wrap}>
      <Table rows={first} caption={`The ${formatPlural(first.length, 'question')} with the lowest pass rate over the last ${formatDays(windowDays)}`} />
      {rest.length > 0 ? (
        <InlineDisclosure label={`Show the other ${formatPlural(rest.length, 'question')}`}>
          <Table rows={rest} caption={`The other ${formatPlural(rest.length, 'question')}, lowest pass rate first`} />
        </InlineDisclosure>
      ) : null}
    </div>
  );
}

const share = (r: ItemStat) => (r.n > 0 ? r.passes / r.n : 1);

function Table({ rows, caption }: { rows: ItemRow[]; caption: string }) {
  return (
    <DataTable caption={caption} hideCaption>
      <thead>
        <tr>
          <th scope="col">Question</th>
          <th scope="col" className={styles.category}>
            Category
          </th>
          <th scope="col" data-num>
            Pass rate
          </th>
          <th scope="col" data-num>
            Refusals
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.itemId} id={itemRowId(r.itemId)} className={styles.row}>
            <th scope="row" className={styles.question}>
              <QuestionCell id={r.itemId} prompt={r.prompt} />
            </th>
            <td className={styles.category}>{CATEGORIES[r.category as Category]?.label ?? r.category}</td>
            <td data-num>
              <span data-main>{formatPercent(share(r), 0)}</span>
              <span data-sub>
                {formatCount(r.passes)} of {formatCount(r.n)}
              </span>
            </td>
            <td data-num>{formatCount(r.refusals)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

/**
 * A question's id in a table row, opening to the exact text the model was sent (the shared inline
 * disclosure). Used by this table and the change page's movers table. Rows that hold one align their
 * cells on the first line once it is open, so the numbers stay level with the id.
 */
export function QuestionCell({ id, prompt }: { id: string; prompt: string | null }) {
  if (!prompt) return <code className={styles.id}>{id}</code>;
  return (
    <InlineDisclosure label={<code className={styles.id}>{id}</code>} className={styles.cell}>
      <p className={`code-block ${styles.prompt}`}>{prompt}</p>
    </InlineDisclosure>
  );
}
