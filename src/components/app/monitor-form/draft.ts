/**
 * The monitor form's editable state, its conversion to the `prompts` JSON the actions accept, and the
 * bookkeeping for the errors a save returns.
 *
 * Validity has one source: the server's input schema (src/server/monitors/input.ts, with the check rules
 * in src/core/suite/checks.ts). The form never blocks a save on rules of its own; it sends every value
 * and shows what the server rejects, all fields in one pass. The browser adds only wording for text the
 * server never sees as typed (an empty box, a number or JSON value that does not parse), and only where
 * the server rejected that field.
 */
import { CHECK_KINDS, type Check, type CheckType } from '@/core/suite/checks';
import type { Schedule, Sensitivity } from '../monitor-labels';

/** The monitor's own settings, as the form's controls hold them. */
export interface MonitorFields {
  name: string;
  provider: string;
  apiModel: string;
  keyId: string;
  system: string;
  maxOutputTokens: string;
  samplesPerPrompt: string;
  schedule: Schedule;
  sensitivity: Sensitivity;
}

export interface DraftCheck {
  key: string;
  type: CheckType;
  /** Raw text per field name of CHECK_KINDS[type]. */
  values: Record<string, string>;
}

export interface DraftPrompt {
  key: string;
  /** The saved prompt's id when editing. */
  id?: string;
  name: string;
  prompt: string;
  checks: DraftCheck[];
}

export interface PromptPayload {
  id?: string;
  name: string;
  prompt: string;
  checks: unknown[];
}

/**
 * Error messages keyed by where the form shows them: a monitor field by name ("apiModel"), a prompt field
 * as "<prompt key>.<field>", a check field as "<prompt key>.<check key>.<field>", a rule about a whole
 * check (e.g. "Set a minimum, a maximum or both") as "<prompt key>.<check key>", and a rule about a
 * prompt's list of checks as "<prompt key>.checks". Keys survive reordering, so an error stays on its field.
 */
export type FieldErrors = Record<string, string>;

export function checkToDraft(check: Check, key: string): DraftCheck {
  const values: Record<string, string> = {};
  for (const field of CHECK_KINDS[check.type].fields) {
    const value = (check as Record<string, unknown>)[field.name];
    if (value === undefined) continue;
    values[field.name] =
      field.input === 'json' ? JSON.stringify(value) : field.input === 'lines' ? (value as string[]).join('\n') : String(value);
  }
  return { key, type: check.type, values };
}

/** A new check of `type`, with the first option preselected for select fields. */
export function emptyCheck(type: CheckType, key: string): DraftCheck {
  const values: Record<string, string> = {};
  for (const field of CHECK_KINDS[type].fields) if (field.input === 'select' && field.options) values[field.name] = field.options[0];
  return { key, type, values };
}

/**
 * The settings with `edits` (values by field name, see `useEarlyEdits`) put in. A new provider brings its own
 * first key, as when it is chosen later: the key menu on screen was still the old provider's.
 */
export function withFieldEdits(fields: MonitorFields, edits: ReadonlyMap<string, string>, keys: ReadonlyArray<{ id: string; provider: string }>): MonitorFields {
  const next: MonitorFields = { ...fields, ...Object.fromEntries([...edits].filter(([name]) => name in fields)) };
  const own = keys.filter((k) => k.provider === next.provider);
  if (!own.some((k) => k.id === next.keyId)) next.keyId = next.provider === fields.provider ? fields.keyId : (own[0]?.id ?? '');
  return next;
}

/**
 * The prompts with `edits` put in, keyed as in FieldErrors ("<prompt>.name", "<prompt>.<check>" for a check's
 * type, "<prompt>.<check>.<field>"). A check given a new type keeps the text of a box both types have: before
 * the script was ready the old type's boxes were still the ones on screen.
 */
export function withPromptEdits(prompts: DraftPrompt[], edits: ReadonlyMap<string, string>): DraftPrompt[] {
  return prompts.map((p) => ({
    ...p,
    name: edits.get(`${p.key}.name`) ?? p.name,
    prompt: edits.get(`${p.key}.prompt`) ?? p.prompt,
    checks: p.checks.map((c) => {
      const at = `${p.key}.${c.key}`;
      const type = (edits.get(at) as CheckType | undefined) ?? c.type;
      const values = { ...(type === c.type ? c.values : emptyCheck(type, c.key).values) };
      for (const field of CHECK_KINDS[type].fields) {
        const value = edits.get(`${at}.${field.name}`);
        if (value !== undefined) values[field.name] = value;
      }
      return { ...c, type, values };
    }),
  }));
}

const JSON_HINT = 'Enter valid JSON, e.g. 42, "USD", true or {"id": 1}. Text needs double quotes.';
const NOT_A_NUMBER = 'Enter a number.';

/**
 * The payload for the action, plus `hints`: wording, keyed like FieldErrors, for values as typed. Every
 * value is sent so the server judges it: an empty box is left out (the schema decides whether the field
 * is required), text that is not a number goes as typed (the schema's number rules reject strings), and
 * JSON that does not parse is left out (every JSON field is required, so the schema rejects the gap).
 * `unreadable`: the keys of number boxes holding text the browser cannot read as a number ("1-2"); such
 * a box reports itself empty, so only the form can tell it apart from one left blank.
 */
export function serialize(prompts: DraftPrompt[], unreadable: ReadonlySet<string> = new Set()): { payload: PromptPayload[]; hints: FieldErrors } {
  const hints: FieldErrors = {};
  const payload = prompts.map((p) => ({
    ...(p.id ? { id: p.id } : {}),
    name: p.name,
    prompt: p.prompt,
    checks: p.checks.map((c) => {
      const check: Record<string, unknown> = { type: c.type };
      for (const field of CHECK_KINDS[c.type].fields) {
        const raw = (c.values[field.name] ?? '').trim();
        const at = `${p.key}.${c.key}.${field.name}`;
        if (raw === '') {
          if (unreadable.has(at)) hints[at] = NOT_A_NUMBER;
          else if (!field.optional) hints[at] = field.input === 'lines' ? 'Add at least one accepted answer.' : 'Fill this in.';
          continue;
        }
        if (field.input === 'number') {
          const n = Number(raw);
          check[field.name] = Number.isFinite(n) ? n : raw;
          if (!Number.isFinite(n)) hints[at] = NOT_A_NUMBER;
        } else if (field.input === 'json') {
          try {
            check[field.name] = JSON.parse(raw);
          } catch {
            hints[at] = JSON_HINT;
          }
        } else if (field.input === 'lines') {
          check[field.name] = raw.split('\n').map((line) => line.trim()).filter(Boolean);
        } else {
          check[field.name] = raw;
        }
      }
      return check;
    }),
  }));
  return { payload, hints };
}

/**
 * Turns a server field-error path ("prompts.2.checks.0.value") into the form's own key
 * ("<promptKey>.<checkKey>.value"), using the order the prompts and checks had when sent. A deeper path
 * (one accepted answer: "…accept.3") belongs to its field; the check's type belongs to the whole check.
 */
export function draftPath(path: string, sent: DraftPrompt[]): string {
  const parts = path.split('.');
  if (parts[0] !== 'prompts' || parts.length < 2) return path;
  const prompt = sent[Number(parts[1])];
  if (!prompt) return path;
  if (parts[2] === 'checks' && parts.length > 3) {
    const field = parts[4] === 'type' ? [] : parts.slice(4, 5);
    return [prompt.key, prompt.checks[Number(parts[3])]?.key ?? '', ...field].join('.');
  }
  return [prompt.key, ...parts.slice(2, 3)].join('.');
}

/**
 * The errors to show after a failed save: every field the server rejected, keyed for the form, worded
 * with the browser's hint where it has one for that field (it saw the text as typed).
 */
export function formErrors(serverErrors: Record<string, string>, sent: DraftPrompt[], hints: FieldErrors): FieldErrors {
  const errors: FieldErrors = {};
  for (const [path, message] of Object.entries(serverErrors)) {
    const at = draftPath(path, sent);
    errors[at] = hints[at] ?? message;
  }
  return errors;
}

/**
 * The errors still standing once the person changes the value at `path`: an error goes as soon as its
 * field is edited. Editing a check's field also settles the check's own rule ("<prompt>.<check>"), and a
 * change to a whole check or prompt (a new type, a removal) settles everything keyed inside it.
 * Returns `errors` itself when nothing changes.
 */
export function afterEdit(errors: FieldErrors, path: string): FieldErrors {
  const parts = path.split('.');
  const check = parts.length === 3 ? `${parts[0]}.${parts[1]}` : null;
  const kept = Object.entries(errors).filter(([at]) => at !== path && at !== check && !at.startsWith(`${path}.`));
  return kept.length === Object.keys(errors).length ? errors : Object.fromEntries(kept);
}

/** The monitor's own fields, in the order MonitorForm shows them before and after the prompts. */
const FIELDS_BEFORE_PROMPTS = ['name', 'provider', 'apiModel', 'keyId', 'system', 'maxOutputTokens', 'samplesPerPrompt'];
const FIELDS_AFTER_PROMPTS = ['schedule', 'sensitivity'];

/**
 * Every key an error can have, in the order the controls they belong to appear in the form. A whole-check
 * error belongs to the check's type menu, which comes before its fields; a prompt's list error belongs to
 * its "Add check" button, after its checks.
 */
export function errorOrder(prompts: DraftPrompt[]): string[] {
  return [
    ...FIELDS_BEFORE_PROMPTS,
    ...prompts.flatMap((p) => [
      `${p.key}.name`,
      `${p.key}.prompt`,
      ...p.checks.flatMap((c) => [`${p.key}.${c.key}`, ...CHECK_KINDS[c.type].fields.map((f) => `${p.key}.${c.key}.${f.name}`)]),
      `${p.key}.checks`,
    ]),
    ...FIELDS_AFTER_PROMPTS,
  ];
}

/** The key of the first field, in document order, that has an error; undefined when none is on a field. */
export function firstError(errors: FieldErrors, prompts: DraftPrompt[]): string | undefined {
  return errorOrder(prompts).find((at) => errors[at] !== undefined);
}
