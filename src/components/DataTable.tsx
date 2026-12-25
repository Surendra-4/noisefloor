import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface DataTableProps {
  /** Says what the table lists; read first by screen readers. */
  caption: ReactNode;
  /** Keep the caption for assistive tech only, when a visible heading already names the table. */
  hideCaption?: boolean;
  /** Row height: default 3.5rem; dense 2.5rem for long lists and tables of figures. */
  density?: 'default' | 'dense';
  /** Extra class on the frame, for page-specific layout such as phone stacking. */
  className?: string;
  /** <thead> and <tbody>. Mark number cells with `data-num` (right-aligned, tabular figures). */
  children: ReactNode;
}

/**
 * The one table look: a hairline frame, a quiet head, 3.5rem rows. Scrolls sideways inside its frame on
 * narrow screens.
 *
 *   <DataTable caption="Recent changes">
 *     <thead><tr><th scope="col">Model</th><th scope="col" data-num>Pass rate</th></tr></thead>
 *     <tbody>…</tbody>
 *   </DataTable>
 *
 * Cell hooks (attributes, no classes needed):
 *   - `data-num` on a cell: right-aligned, tabular figures, no wrapping.
 *   - `data-main` on a span: the cell's main value or name (--text-ui 500, --color-text), on its own line.
 *   - `data-sub` on a span: the second line under it (served by, interval, note), --text-label subtle.
 *   - `data-row-link` on the row's name link: it covers the whole row, which lights up on hover.
 *   - `<td data-chevron><ChevronRightIcon size={16} /></td>` ends a linked row (its <th> holds a visually
 *     hidden "Open").
 */
export function DataTable({ caption, hideCaption, density, className, children }: DataTableProps) {
  return (
    <div
      className={className ? `${styles.frame} ${className}` : styles.frame}
      role="region"
      aria-label={typeof caption === 'string' ? caption : undefined}
      tabIndex={0}
    >
      <table className={styles.table} data-dense={density === 'dense' ? '' : undefined}>
        <caption className={hideCaption ? 'visually-hidden' : styles.caption}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
