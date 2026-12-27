'use client';

import Form from 'next/form';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { Input, Select } from '@/components/Form';
import { SearchIcon } from '@/components/icons';
import { useEarlyEdits } from '@/components/app/useEarlyEdits';
import { useCommittedSelect } from '@/components/useCommittedSelect';
import styles from './page.module.css';

export interface ModelsToolbarProps {
  /** The search in force ("" for none). */
  query: string;
  /** The sort key in force. */
  sort: string;
  /** The direction in force when it is not the sort's own first direction; "" when it is (then it is not sent). */
  dir: string;
  options: Array<{ value: string; label: string }>;
}

/**
 * Search and sort for the models table: a GET form to /models (`q`, `sort`, `dir`), so it works
 * without JavaScript (the page renders the list the URL asks for, and Apply is in <noscript>). With
 * JavaScript, a sort picked from the list applies at once; the arrow keys only move through the
 * options, and Enter or leaving the menu applies the one shown. An empty search is not sent, so the
 * address carries no empty `q=` (without JavaScript the page drops it). The controls follow the URL
 * without remounting, so focus stays where it was when the list updates. What a visitor typed or picked
 * before the script was ready is kept: the search text here, the sort by `useCommittedSelect`.
 */
export function ModelsToolbar({ query, sort, dir, options }: ModelsToolbarProps) {
  const [search, setSearch] = useState(query);
  const [seenQuery, setSeenQuery] = useState(query);
  if (seenQuery !== query) {
    setSeenQuery(query);
    setSearch(query);
  }
  const early = useEarlyEdits((edits) => {
    const typed = edits.get('q');
    if (typed !== undefined) setSearch(typed);
  });

  const sortSelect = useCommittedSelect(sort, (select) => {
    const form = select.form;
    if (!form) return;
    // A new sort starts in its own first direction, so the current one is not sent. The form is read
    // while it submits, so the field is back at once.
    const current = form.elements.namedItem('dir');
    const held = current instanceof HTMLInputElement ? current : null;
    if (held) held.disabled = true;
    form.requestSubmit();
    if (held) held.disabled = false;
  });

  return (
    <Form id={early.id} action="/models" scroll={false} onSubmit={(event) => leaveOutEmptySearch(event.currentTarget)} className={styles.toolbar} role="search" aria-label="Models">
      <div className={styles.search}>
        <label htmlFor="models-q" className="visually-hidden">
          Find a model
        </label>
        <SearchIcon size={16} className={styles.searchIcon} />
        <Input
          id="models-q"
          name="q"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Name, maker, provider or id"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          className={styles.searchInput}
        />
      </div>
      <div className={styles.sort}>
        <label htmlFor="models-sort" className={styles.sortLabel}>
          Sort by
        </label>
        <Select id="models-sort" name="sort" {...sortSelect} className={styles.sortSelect}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        {dir ? <input type="hidden" name="dir" value={dir} /> : null}
      </div>
      <noscript>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </noscript>
    </Form>
  );
}

/**
 * Keeps an empty search box out of the submission. The form is read while it submits, so the box loses
 * its name only until then; it stays enabled, so focus stays in it.
 */
function leaveOutEmptySearch(form: HTMLFormElement) {
  const search = form.elements.namedItem('q');
  if (!(search instanceof HTMLInputElement) || search.value.trim() !== '') return;
  search.removeAttribute('name');
  queueMicrotask(() => search.setAttribute('name', 'q'));
}
