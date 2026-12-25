'use client';

import { useId } from 'react';
import { Button } from '@/components/Button';
import { Field, Input, Select, Textarea } from '@/components/Form';
import { AlertIcon } from '@/components/icons';
import { CHECK_KINDS, type CheckType } from '@/core/suite/checks';
import { emptyCheck, type DraftCheck } from './draft';
import styles from './MonitorForm.module.css';

const TYPES = Object.keys(CHECK_KINDS) as CheckType[];
/** Field names whose capitalised form would read badly as a label. */
const FIELD_LABELS: Record<string, string> = { accept: 'Accepted answers', of: 'What to count', min: 'Minimum', max: 'Maximum' };
const label = (name: string) => FIELD_LABELS[name] ?? name[0].toUpperCase() + name.slice(1);

export interface CheckEditorProps {
  check: DraftCheck;
  /**
   * Where this check's errors are keyed in the form ("<prompt key>.<check key>"). Its controls carry it
   * as `data-path` (the type menu for the check as a whole, "<path>.<field>" for each field), so the
   * form can move focus to the first error.
   */
  path: string;
  /** "Check 2 of prompt 1", for the remove button's accessible name. */
  name: string;
  /** Visible label of the check's type menu, e.g. "Check 2". Defaults to "Check". */
  title?: string;
  /** The check after an edit, with the field that changed; no field when the type changed. */
  onChange: (check: DraftCheck, field?: string) => void;
  onRemove?: () => void;
  /** Errors for this check: by field name, plus "" for the check as a whole. */
  errors: Record<string, string>;
}

/**
 * One check: its type, its fields as CHECK_KINDS describes them, and what it means in plain words.
 * The type menu is labelled in the check's own header row, so the remove action sits on the same
 * line as the check's name instead of beside a control whose height varies with its help text.
 */
export function CheckEditor({ check, path, name, title = 'Check', onChange, onRemove, errors }: CheckEditorProps) {
  const kind = CHECK_KINDS[check.type];
  const set = (field: string, value: string) => onChange({ ...check, values: { ...check.values, [field]: value } }, field);
  const id = `c${useId().replace(/:/g, '')}`;
  // A rule about the check as a whole ("Set a minimum, a maximum or both"); the type menu, where focus
  // goes for it, announces it.
  const checkError = errors[''];

  return (
    <div className={styles.check} role="group" aria-label={name}>
      <div className={styles.checkHead}>
        <label htmlFor={`${id}-type`} className={styles.checkLabel}>
          {title}
        </label>
        {onRemove ? (
          <Button variant="quiet" className={styles.remove} onClick={onRemove} aria-label={`Remove ${name.toLowerCase()}`}>
            Remove
          </Button>
        ) : null}
      </div>
      <div className={styles.checkType}>
        <p id={`${id}-desc`} className={styles.checkHelp}>
          {kind.description}
        </p>
        <Select
          id={`${id}-type`}
          value={check.type}
          onChange={(e) => onChange(emptyCheck(e.target.value as CheckType, check.key))}
          aria-describedby={checkError ? `${id}-desc ${id}-error` : `${id}-desc`}
          data-focus={`${check.key}-type`}
          data-path={path}
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {CHECK_KINDS[t].label}
            </option>
          ))}
        </Select>
      </div>
      {kind.fields.length > 0 ? (
        <div className={styles.checkFields} data-count={kind.fields.length}>
          {kind.fields.map((f) => {
            const value = check.values[f.name] ?? '';
            const common = { value, onChange: (e: { target: { value: string } }) => set(f.name, e.target.value), 'data-path': `${path}.${f.name}` };
            return (
              <Field key={f.name} label={label(f.name)} help={f.help} required={!f.optional} error={errors[f.name]}>
                {f.input === 'select' ? (
                  <Select {...common}>
                    {f.options?.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                ) : f.input === 'json' || f.input === 'lines' ? (
                  <Textarea {...common} data rows={f.input === 'lines' ? 3 : 2} spellCheck={false} className={styles.short} />
                ) : (
                  <Input
                    {...common}
                    {...(f.input === 'number' ? { type: 'number', step: 'any', inputMode: 'decimal' as const } : { type: 'text' })}
                    spellCheck={false}
                  />
                )}
              </Field>
            );
          })}
        </div>
      ) : null}
      {checkError ? (
        <p className={styles.error} id={`${id}-error`}>
          <AlertIcon size={16} />
          <span>{checkError}</span>
        </p>
      ) : null}
    </div>
  );
}
