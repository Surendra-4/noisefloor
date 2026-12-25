'use client';

import Form from 'next/form';
import { Button } from '../Button';
import { Select } from '../Form';
import { useCommittedSelect } from '../useCommittedSelect';
import styles from './ChangesRecord.module.css';

export interface ModelFilterProps {
  /** The kind filter in force, kept when the model changes. */
  kind: string | null;
  /** The model in force ("" for all). */
  modelId: string;
  options: Array<{ value: string; label: string }>;
}

/**
 * The changes page's model picker: a GET form to /changes, so it works without
 * JavaScript (the page renders the record the URL asks for, and the Show button is in <noscript>).
 * With JavaScript, a model picked from the list applies at once; the arrow keys only move through the
 * options, and Enter or leaving the menu applies the one shown. The select follows the URL without
 * remounting, so focus stays on it when the record updates.
 */
export function ModelFilter({ kind, modelId, options }: ModelFilterProps) {
  const model = useCommittedSelect(modelId, (select) => {
    // "All models" leaves the parameter out, so the address reads /changes rather than /changes?model=.
    // A control without a name is not sent; the form is read while it submits, so the name is back at once.
    const all = !select.value;
    if (all) select.removeAttribute('name');
    select.form?.requestSubmit();
    if (all) select.setAttribute('name', 'model');
  });
  return (
    <Form action="/changes" scroll={false} className={styles.modelForm}>
      {kind ? <input type="hidden" name="kind" value={kind} /> : null}
      <label htmlFor="changes-model" className={styles.label}>
        Model
      </label>
      <div className={styles.select}>
        <Select id="changes-model" name="model" {...model}>
          <option value="">All models</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>
      <noscript>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </noscript>
    </Form>
  );
}
