'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Button, LinkButton } from '@/components/Button';
import { Field, FormError, Input, Select, Textarea } from '@/components/Form';
import { Callout } from '@/components/Callout';
import { formatCount, formatPlural } from '@/components/format';
import { AlertIcon, ArrowDownIcon, ArrowUpIcon, PlusIcon } from '@/components/icons';
import { Panel } from '@/components/Panel';
import contents from '@/components/read/contents.module.css';
import type { Check } from '@/core/suite/checks';
import { createMonitor, updateMonitor } from '@/server/monitors/actions';
import { Choice } from '../Choice';
import choices from '../choices.module.css';
import { isConnectionError } from '../connection';
import { RUNS_PER_DAY, SCHEDULE_LABELS, SENSITIVITY_LABELS, falseAlarmRate, type Schedule, type Sensitivity } from '../monitor-labels';
import { useActionForm } from '../useActionForm';
import { useEarlyEdits } from '../useEarlyEdits';
import { CheckEditor } from './CheckEditor';
import {
  afterEdit,
  checkToDraft,
  emptyCheck,
  firstError,
  formErrors,
  serialize,
  withFieldEdits,
  withPromptEdits,
  type DraftPrompt,
  type FieldErrors,
  type MonitorFields,
} from './draft';
import { InlineKeyAdd, type FormKey, type FormProvider } from './InlineKeyAdd';
import styles from './MonitorForm.module.css';

export interface SavedMonitor {
  id: string;
  name: string;
  provider: string;
  apiModel: string;
  keyId: string;
  system: string | null;
  maxOutputTokens: number;
  samplesPerPrompt: number;
  schedule: Schedule;
  sensitivity: Sensitivity;
  prompts: Array<{ id: string; name: string; prompt: string; checks: Check[] }>;
}

export interface MonitorFormProps {
  /** The monitor being edited; absent when creating. */
  monitor?: SavedMonitor;
  keys: FormKey[];
  providers: FormProvider[];
  limits: { promptsPerMonitor: number; maxSamplesPerPrompt: number; maxOutputTokens: number; maxPromptChars: number };
  /** Expected false alarms per 1,000 runs, by sensitivity (`monitorSensitivity`). */
  falseAlarms: Record<Sensitivity, number>;
  /** Completed runs before a monitor can alert (`monitorDetectConfig.minBaseline`). */
  minBaseline: number;
}

/** `checksSchema` allows this many checks per prompt. */
const MAX_CHECKS = 20;

/** The form's sections, for the "On this page" list in the side rail (wide screens only). */
const SECTIONS = [
  { id: 'mf-model', label: 'Model' },
  { id: 'mf-request', label: 'Request' },
  { id: 'mf-prompts', label: 'Prompts' },
  { id: 'mf-schedule', label: 'Schedule and alerts' },
];

const SENSITIVITY_HINTS: Record<Sensitivity, string> = {
  low: 'Flags only large changes.',
  medium: 'A balance between missed changes and false alarms.',
  high: 'Catches smaller changes, at the cost of more false alarms.',
};

const draftPrompts = (saved: SavedMonitor['prompts']): DraftPrompt[] =>
  saved.map((p, i) => ({ key: `p${i}`, id: p.id, name: p.name, prompt: p.prompt, checks: p.checks.map((c, j) => checkToDraft(c, `p${i}c${j}`)) }));

/** "every 21 days", "every 7 months", "every 5.5 years": how often a false alarm is expected. */
function falseAlarmSpan(perThousand: number, runsPerDay: number): string {
  const days = 1000 / (perThousand * runsPerDay);
  if (days < 60) return formatPlural(Math.round(days), 'day');
  if (days < 365) return formatPlural(Math.round(days / 30), 'month');
  return `${(days / 365).toFixed(1)} years`;
}

/** The `data-focus` selector for a control the form moves focus to after adding, removing or moving something. */
const focusAt = (name: string) => `[data-focus="${name}"]`;

/** The keys of the form's number boxes holding text the browser cannot read as a number (they report ""). */
const unreadableNumbers = (form: HTMLFormElement) =>
  new Set(
    Array.from(form.querySelectorAll<HTMLInputElement>('input[type="number"][data-path]'))
      .filter((input) => input.validity.badInput)
      .map((input) => input.dataset.path ?? ''),
  );

/** The last failed save, for the summary above the form. */
interface Failure {
  /** Counts failures, so a repeated message is announced again (once per save). */
  id: number;
  message: string;
  /** The server named fields; the summary then goes once every one of them has been edited. */
  named: boolean;
  /** No field to focus, so focus goes to the summary, which is then read on focus instead of as an alert. */
  focusSummary: boolean;
}

/**
 * Create or edit a monitor. The prompt list is client state sent as one JSON field, so this form
 * needs JavaScript; the settings above it are ordinary named fields.
 *
 * Every save goes to the server, which checks every field against the one input schema and names each
 * one that is wrong (see ./draft). Each error stays on its field until that field is edited.
 *
 * The router keeps a page it leaves, with its state. After a saved edit the form starts again from what was
 * saved, so opening it later does not show the old result (and leave again at once), and new prompts have ids.
 */
export function MonitorForm(props: MonitorFormProps) {
  const [saves, setSaves] = useState(0);
  return <Editor key={saves} {...props} onLeft={() => setSaves((n) => n + 1)} />;
}

function Editor({
  monitor,
  keys,
  providers,
  limits,
  falseAlarms,
  minBaseline,
  onLeft,
}: MonitorFormProps & {
  /** The page has gone off screen after a saved edit. */
  onLeft: () => void;
}) {
  const router = useRouter();
  const back = monitor ? `/monitors/${monitor.id}` : '/monitors';
  const { state, pending, form } = useActionForm(monitor ? updateMonitor : createMonitor);
  const [leaving, startLeaving] = useTransition();
  const saving = pending || leaving;
  const counter = useRef(0);
  const newKey = () => `n${++counter.current}`;

  const firstProvider = monitor?.provider ?? (keys.find((k) => providers.some((p) => p.id === k.provider))?.provider || providers[0]?.id) ?? '';
  const [fields, setFields] = useState<MonitorFields>({
    name: monitor?.name ?? '',
    provider: firstProvider,
    apiModel: monitor?.apiModel ?? '',
    keyId: monitor?.keyId ?? keys.find((k) => k.provider === firstProvider)?.id ?? '',
    system: monitor?.system ?? '',
    maxOutputTokens: String(monitor?.maxOutputTokens ?? Math.min(1024, limits.maxOutputTokens)),
    samplesPerPrompt: String(monitor?.samplesPerPrompt ?? Math.min(3, limits.maxSamplesPerPrompt)),
    schedule: monitor?.schedule ?? 'daily',
    sensitivity: monitor?.sensitivity ?? 'medium',
  });
  const [prompts, setPrompts] = useState<DraftPrompt[]>(() =>
    monitor ? draftPrompts(monitor.prompts) : [{ key: 'p0', name: '', prompt: '', checks: [emptyCheck('contains', 'p0c0')] }],
  );
  const early = useEarlyEdits((edits) => {
    setFields((f) => withFieldEdits(f, edits, keys));
    setPrompts((ps) => withPromptEdits(ps, edits));
  });
  const [addingKey, setAddingKey] = useState(false);
  // What the last save sent: the prompts, to map the server's index-based error paths back onto the
  // prompts as they are now, and the browser's wording for values as typed.
  const [sent, setSent] = useState<{ prompts: DraftPrompt[]; hints: FieldErrors } | null>(null);
  // The errors on screen, from the last failed save, less those whose fields have been edited since.
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [result, setResult] = useState(state);
  const summary = useRef<HTMLDivElement>(null);
  // A control to focus once it is on screen (the one that replaced a removed or disabled control).
  const pendingFocus = useRef<{ selector: string; waited: boolean } | null>(null);

  const { payload } = useMemo(() => serialize(prompts), [prompts]);
  const savedChecks = useMemo(
    () => new Map(monitor ? serialize(draftPrompts(monitor.prompts)).payload.map((p) => [p.id, JSON.stringify(p.checks)]) : []),
    [monitor],
  );

  // A new action result replaces the errors on screen with the ones it names.
  if (result !== state) {
    setResult(state);
    if (state && !state.ok && isConnectionError(state.error)) {
      // Nothing was judged, so the field errors already on screen still stand.
      setFailure({ id: (failure?.id ?? 0) + 1, message: state.error, named: false, focusSummary: true });
    } else if (state && !state.ok) {
      const next = formErrors(state.fieldErrors ?? {}, sent?.prompts ?? prompts, sent?.hints ?? {});
      setErrors(next);
      setFailure({
        id: (failure?.id ?? 0) + 1,
        message: next.prompts ?? state.error,
        named: state.fieldErrors !== undefined,
        focusSummary: firstError(next, prompts) === undefined,
      });
    }
  }

  /** Drops the errors that editing the values at `paths` settles. */
  const edited = (...paths: string[]) => setErrors((e) => paths.reduce(afterEdit, e));
  const set = <K extends keyof MonitorFields>(name: K, value: MonitorFields[K]) => {
    setFields((f) => ({ ...f, [name]: value }));
    edited(name);
  };

  /** The control an error key belongs to: marked with `data-path`, or the chosen radio of a group. */
  const errorControl = (path: string) =>
    form.ref.current?.querySelector<HTMLElement>(`[data-path="${path}"], input[type="radio"][name="${path}"]:checked`);

  useEffect(() => {
    // After a failed save: focus the first field, in document order, that is wrong; failing that, the summary.
    if (state && !state.ok) {
      // A connection error is about the save, not a field: focus goes to the summary, which says so.
      const path = isConnectionError(state.error) ? undefined : firstError(errors, prompts);
      ((path ? errorControl(path) : null) ?? summary.current)?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per action result
  }, [state]);

  // An edit saves in place; go back to the monitor, where the new settings show. In a transition, started
  // before the browser paints, so the button stays busy from the save until the monitor is on screen.
  useLayoutEffect(() => {
    if (!state?.ok) return;
    startLeaving(() => router.push(back));
    return onLeft;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per action result
  }, [state]);

  // After every render: move focus where an add, remove or move asked for it. A control that is not on
  // screen yet stays pending: the key menu appears only when the refreshed key list arrives, after the
  // first key is saved. After such a wait, focus moves only if it is still lost (on <body>).
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    const target = form.ref.current?.querySelector<HTMLElement>(pending.selector);
    if (!target) {
      pending.waited = true;
      return;
    }
    pendingFocus.current = null;
    if (!pending.waited || !document.activeElement || document.activeElement === document.body) target.focus();
  });
  const focusNext = (selector: string) => {
    pendingFocus.current = { selector, waited: false };
  };

  const provider = providers.find((p) => p.id === fields.provider);
  const providerKeys = keys.filter((k) => k.provider === fields.provider);

  // Edits that make earlier runs incomparable (the server resets the baseline for exactly these).
  const resets = monitor
    ? [
        fields.provider !== monitor.provider && 'the provider',
        fields.apiModel.trim() !== monitor.apiModel && 'the model',
        (fields.system.trim() || null) !== monitor.system && 'the system prompt',
        Number(fields.maxOutputTokens) !== monitor.maxOutputTokens && 'the output token cap',
      ].filter((x): x is string => Boolean(x))
    : [];
  const original = new Map(monitor?.prompts.map((p) => [p.id, p]));
  const rewritten = (p: DraftPrompt, i: number) => {
    const saved = p.id ? original.get(p.id) : undefined;
    return saved !== undefined && (saved.prompt !== p.prompt.trim() || savedChecks.get(p.id) !== JSON.stringify(payload[i].checks));
  };
  const rewrittenCount = prompts.filter(rewritten).length;
  const removed = monitor?.prompts.filter((s) => !prompts.some((p) => p.id === s.id)) ?? [];

  const samples = Number(fields.samplesPerPrompt) || 0;
  const cap = Number(fields.maxOutputTokens) || 0;
  const requests = prompts.length * samples;
  const perDay = RUNS_PER_DAY[fields.schedule];

  const updatePrompt = (key: string, change: Partial<DraftPrompt>) => setPrompts((ps) => ps.map((p) => (p.key === key ? { ...p, ...change } : p)));
  const editPrompt = (key: string, field: 'name' | 'prompt', value: string) => {
    updatePrompt(key, { [field]: value });
    edited(`${key}.${field}`);
  };
  const move = (from: number, to: number) => {
    const key = prompts[from].key;
    // Keep focus on the pressed arrow (React may move its node, which drops focus); once the prompt
    // reaches an end that arrow is disabled, so focus the other one.
    const arrow = to === 0 ? 'down' : to === prompts.length - 1 ? 'up' : to < from ? 'up' : 'down';
    focusNext(focusAt(`${key}-${arrow}`));
    setPrompts((ps) => {
      const next = [...ps];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  };
  const removePrompt = (i: number) => {
    const neighbour = prompts[i + 1] ?? prompts[i - 1];
    if (neighbour) focusNext(`#${titleId(neighbour.key)}`);
    setPrompts((ps) => ps.filter((_, j) => j !== i));
    edited('prompts', prompts[i].key);
  };
  const addPrompt = () => {
    const key = newKey();
    focusNext(focusAt(`${key}-name`));
    setPrompts((ps) => [...ps, { key, name: '', prompt: '', checks: [emptyCheck('contains', `${key}c0`)] }]);
    edited('prompts');
  };
  const addCheck = (p: DraftPrompt) => {
    const key = newKey();
    focusNext(focusAt(`${key}-type`));
    updatePrompt(p.key, { checks: [...p.checks, emptyCheck('contains', key)] });
    edited(`${p.key}.checks`);
  };
  const removeCheck = (p: DraftPrompt, j: number) => {
    const neighbour = p.checks[j + 1] ?? p.checks[j - 1];
    focusNext(neighbour ? focusAt(`${neighbour.key}-type`) : focusAt(`${p.key}-add-check`));
    updatePrompt(p.key, { checks: p.checks.filter((_, k) => k !== j) });
    edited(`${p.key}.checks`, `${p.key}.${p.checks[j].key}`);
  };

  return (
    <form
      id={early.id}
      {...form}
      onSubmit={(event) => {
        setSent({ prompts, hints: serialize(prompts, unreadableNumbers(event.currentTarget)).hints });
        form.onSubmit(event);
      }}
      className={styles.form}
      noValidate
    >
      <div className={styles.fields}>
        <noscript>
          <Callout variant="notice" title="This form needs JavaScript" titleAs="p">
            <p>The prompt and check editor runs in your browser. Turn on JavaScript for this site to create or edit a monitor.</p>
          </Callout>
        </noscript>

        <div ref={summary} tabIndex={-1} className={styles.summary}>
          {failure && (!failure.named || Object.keys(errors).length > 0) ? (
            failure.focusSummary ? (
              // Focus comes here, which reads it; as an alert as well it would be read twice.
              <Callout variant="changed" size="sm" word="Error" as="div">
                <div>{failure.message}</div>
              </Callout>
            ) : (
              <FormError key={failure.id}>{failure.message}</FormError>
            )
          ) : null}
        </div>

        {monitor ? <input type="hidden" name="id" value={monitor.id} /> : null}
        <input type="hidden" name="prompts" value={JSON.stringify(payload)} />

        <section className={styles.section} aria-labelledby="mf-model">
          <div className={styles.sectionHead}>
            <h2 id="mf-model" className="section-title">
              Model
            </h2>
            <p className="section-intro">The model to watch, and the key the monitor uses to call it.</p>
          </div>
          <Field label="Monitor name" help="For you, in the list and in alerts, e.g. “Support bot answers”." error={errors.name}>
            <Input name="name" value={fields.name} onChange={(e) => set('name', e.target.value)} maxLength={80} autoComplete="off" data-path="name" />
          </Field>
          <div className={styles.pair}>
            <Field label="Provider" help="The API your product sends its requests to." error={errors.provider}>
              <Select
                name="provider"
                value={fields.provider}
                onChange={(e) => {
                  const next = e.target.value;
                  setFields((f) => ({ ...f, provider: next, keyId: keys.find((k) => k.provider === next)?.id ?? '' }));
                  setAddingKey(false);
                  edited('provider', 'keyId');
                }}
                data-path="provider"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Model" help={provider?.modelHint} error={errors.apiModel}>
              <Input
                name="apiModel"
                value={fields.apiModel}
                onChange={(e) => set('apiModel', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                className={styles.mono}
                data-path="apiModel"
              />
            </Field>
          </div>

          {providerKeys.length > 0 ? (
            <div className={styles.keyRow}>
              <Field label="API key" help="The monitor sends every request on this key." error={errors.keyId}>
                <Select name="keyId" value={fields.keyId} onChange={(e) => set('keyId', e.target.value)} data-path="keyId">
                  {providerKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label} (ends in {k.last4})
                    </option>
                  ))}
                </Select>
              </Field>
              {provider && !addingKey ? (
                <Button
                  variant="quiet"
                  className={styles.inlineAction}
                  onClick={() => setAddingKey(true)}
                  icon={<PlusIcon size={16} />}
                  iconPosition="start"
                  data-focus="add-key"
                >
                  Add another {provider.label} key
                </Button>
              ) : null}
            </div>
          ) : (
            <input type="hidden" name="keyId" value="" />
          )}
          {provider && (providerKeys.length === 0 || addingKey) ? (
            <InlineKeyAdd
              provider={provider}
              first={providerKeys.length === 0}
              error={providerKeys.length === 0 ? errors.keyId : undefined}
              onKeyInput={() => edited('keyId')}
              onAdded={(id) => {
                set('keyId', id);
                setAddingKey(false);
                // The first key's menu is drawn by the refreshed page, so this may wait a render or two.
                focusNext('select[name="keyId"]');
              }}
              onCancel={
                providerKeys.length > 0
                  ? () => {
                      setAddingKey(false);
                      focusNext(focusAt('add-key'));
                    }
                  : undefined
              }
            />
          ) : null}
        </section>

        <section className={styles.section} aria-labelledby="mf-request">
          <div className={styles.sectionHead}>
            <h2 id="mf-request" className="section-title">
              Request
            </h2>
            <p className="section-intro">Sent with every prompt, the way your product sends it.</p>
          </div>
          <Field
            label="System prompt"
            required={false}
            help="Sent before every prompt, as your product sends it. Leave empty if you use none."
            error={errors.system}
          >
            <Textarea
              name="system"
              value={fields.system}
              onChange={(e) => set('system', e.target.value)}
              rows={3}
              data
              maxLength={limits.maxPromptChars}
              className={styles.grow}
              data-path="system"
            />
          </Field>
          <div className={styles.pair}>
            <Field label="Output token cap" help={`Per reply, up to ${formatCount(limits.maxOutputTokens)}. Bounds what each request can cost.`} error={errors.maxOutputTokens}>
              <Input
                name="maxOutputTokens"
                type="number"
                inputMode="numeric"
                min={1}
                max={limits.maxOutputTokens}
                value={fields.maxOutputTokens}
                onChange={(e) => set('maxOutputTokens', e.target.value)}
                className={styles.number}
                data-path="maxOutputTokens"
              />
            </Field>
            <Field
              label="Samples per prompt"
              help={`1 to ${limits.maxSamplesPerPrompt}. Models answer differently each time; more samples detect smaller changes.`}
              error={errors.samplesPerPrompt}
            >
              <Input
                name="samplesPerPrompt"
                type="number"
                inputMode="numeric"
                min={1}
                max={limits.maxSamplesPerPrompt}
                value={fields.samplesPerPrompt}
                onChange={(e) => set('samplesPerPrompt', e.target.value)}
                className={styles.number}
                data-path="samplesPerPrompt"
              />
            </Field>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="mf-prompts">
          <div className={styles.sectionHead}>
            <h2 id="mf-prompts" className="section-title">
              Prompts
            </h2>
            <p className="section-intro">
              <span className={styles.count}>
                {prompts.length} of {limits.promptsPerMonitor}.
              </span>{' '}
              A sample passes when every one of its prompt’s checks passes.
            </p>
          </div>
          <ol className={styles.promptList}>
            {prompts.map((p, i) => {
              const label = `Prompt ${i + 1}`;
              const promptErrors = errors[`${p.key}.checks`];
              return (
                <li key={p.key}>
                  <Panel as="div" flush className={styles.prompt} role="group" aria-labelledby={titleId(p.key)}>
                    <div className={styles.promptHead}>
                      <h3 id={titleId(p.key)} className={`section-subtitle ${styles.promptTitle}`} tabIndex={-1}>
                        {label}
                      </h3>
                      {prompts.length > 1 ? (
                        <div className={styles.promptTools}>
                          <Button
                            variant="quiet"
                            className={styles.iconButton}
                            onClick={() => move(i, i - 1)}
                            disabled={i === 0}
                            aria-label={`Move ${label.toLowerCase()} up`}
                            data-focus={`${p.key}-up`}
                          >
                            <ArrowUpIcon size={16} />
                          </Button>
                          <Button
                            variant="quiet"
                            className={styles.iconButton}
                            onClick={() => move(i, i + 1)}
                            disabled={i === prompts.length - 1}
                            aria-label={`Move ${label.toLowerCase()} down`}
                            data-focus={`${p.key}-down`}
                          >
                            <ArrowDownIcon size={16} />
                          </Button>
                          <Button variant="quiet" className={styles.remove} onClick={() => removePrompt(i)} aria-label={`Remove ${label.toLowerCase()}`}>
                            Remove
                          </Button>
                        </div>
                      ) : null}
                    </div>
                    <div className={styles.promptBody}>
                      {rewritten(p, i) ? (
                        <Callout variant="caution" size="sm" as="div">
                          <p>The text or checks changed, so saving starts this prompt’s history again; its earlier results stop counting.</p>
                        </Callout>
                      ) : null}
                      <Field label="Name" help="Shown in results and alerts." error={errors[`${p.key}.name`]}>
                        <Input
                          value={p.name}
                          onChange={(e) => editPrompt(p.key, 'name', e.target.value)}
                          maxLength={80}
                          autoComplete="off"
                          data-focus={`${p.key}-name`}
                          data-path={`${p.key}.name`}
                        />
                      </Field>
                      <Field
                        label="Prompt"
                        help={`Exactly what is sent to the model. ${formatCount(p.prompt.length)} of ${formatCount(limits.maxPromptChars)} characters.`}
                        error={errors[`${p.key}.prompt`]}
                      >
                        <Textarea
                          value={p.prompt}
                          onChange={(e) => editPrompt(p.key, 'prompt', e.target.value)}
                          rows={5}
                          data
                          maxLength={limits.maxPromptChars}
                          className={styles.grow}
                          data-path={`${p.key}.prompt`}
                        />
                      </Field>
                    </div>
                    <div className={styles.checks}>
                      <h4 className={styles.checksHeading}>Checks</h4>
                      <ul className={styles.checkList}>
                        {p.checks.map((c, j) => (
                          <li key={c.key}>
                            <CheckEditor
                              check={c}
                              path={`${p.key}.${c.key}`}
                              title={`Check ${j + 1}`}
                              name={`Check ${j + 1} of ${label.toLowerCase()}`}
                              onChange={(next, field) => {
                                updatePrompt(p.key, { checks: p.checks.map((x) => (x.key === c.key ? next : x)) });
                                edited(field ? `${p.key}.${c.key}.${field}` : `${p.key}.${c.key}`);
                              }}
                              onRemove={p.checks.length > 1 ? () => removeCheck(p, j) : undefined}
                              errors={Object.fromEntries(
                                Object.entries(errors)
                                  .filter(([k]) => k === `${p.key}.${c.key}` || k.startsWith(`${p.key}.${c.key}.`))
                                  .map(([k, v]) => [k.slice(`${p.key}.${c.key}.`.length), v]),
                              )}
                            />
                          </li>
                        ))}
                      </ul>
                      {promptErrors ? (
                        <p className={styles.error}>
                          <AlertIcon size={16} />
                          <span>{promptErrors}</span>
                        </p>
                      ) : null}
                      <Button
                        variant="quiet"
                        className={styles.inlineAction}
                        onClick={() => addCheck(p)}
                        disabled={p.checks.length >= MAX_CHECKS}
                        icon={<PlusIcon size={16} />}
                        iconPosition="start"
                        data-focus={`${p.key}-add-check`}
                        data-path={`${p.key}.checks`}
                      >
                        {p.checks.length >= MAX_CHECKS ? `${MAX_CHECKS} checks is the limit` : 'Add check'}
                      </Button>
                    </div>
                  </Panel>
                </li>
              );
            })}
          </ol>
          <Button
            variant="quiet"
            className={styles.inlineAction}
            onClick={addPrompt}
            disabled={prompts.length >= limits.promptsPerMonitor}
            icon={<PlusIcon size={16} />}
            iconPosition="start"
          >
            {prompts.length >= limits.promptsPerMonitor ? `${limits.promptsPerMonitor} prompts is the limit` : 'Add prompt'}
          </Button>
        </section>

        <section className={styles.section} aria-labelledby="mf-schedule">
          <div className={styles.sectionHead}>
            <h2 id="mf-schedule" className="section-title">
              Schedule and alerts
            </h2>
            <p className="section-intro">How often to run, and how large a change must be before you are alerted.</p>
          </div>
          <div className={styles.choiceGroup}>
            <fieldset className={choices.choices} aria-describedby={errors.schedule ? 'mf-schedule-error' : undefined}>
              <legend className={choices.legend}>Run</legend>
              {(Object.keys(SCHEDULE_LABELS) as Schedule[]).map((s) => (
                <Choice
                  key={s}
                  name="schedule"
                  value={s}
                  checked={fields.schedule === s}
                  onChange={() => set('schedule', s)}
                  label={SCHEDULE_LABELS[s]}
                  help={
                    s === 'manual'
                      ? 'No schedule and no alerts from scheduled runs; useful for trying prompts out.'
                      : s === 'hourly'
                        ? // GitHub's scheduler starts the worker a few times a day, not every hour (the docs page gives the counts).
                          `The first ${minBaseline} runs learn what normal looks like. During the beta an hourly monitor runs a few times a day, not every hour.`
                        : `The first ${minBaseline} runs learn what normal looks like: about ${minBaseline} days.`
                  }
                />
              ))}
            </fieldset>
            {errors.schedule ? (
              <p className={styles.error} id="mf-schedule-error">
                <AlertIcon size={16} />
                <span>{errors.schedule}</span>
              </p>
            ) : null}
          </div>
          <div className={styles.choiceGroup}>
            <fieldset className={choices.choices} aria-describedby={errors.sensitivity ? 'mf-sensitivity-error' : undefined}>
              <legend className={choices.legend}>Sensitivity</legend>
              {(Object.keys(SENSITIVITY_LABELS) as Sensitivity[]).map((s) => (
                <Choice
                  key={s}
                  name="sensitivity"
                  value={s}
                  checked={fields.sensitivity === s}
                  onChange={() => set('sensitivity', s)}
                  label={SENSITIVITY_LABELS[s]}
                  help={`${SENSITIVITY_HINTS[s]} Expect ${falseAlarmRate(falseAlarms[s])} of a model that never changes${
                    perDay > 0 ? `; at ${fields.schedule} runs, one every ${falseAlarmSpan(falseAlarms[s], perDay)}` : ''
                  }.`}
                />
              ))}
            </fieldset>
            {errors.sensitivity ? (
              <p className={styles.error} id="mf-sensitivity-error">
                <AlertIcon size={16} />
                <span>{errors.sensitivity}</span>
              </p>
            ) : null}
          </div>
        </section>
      </div>

      {/*
        The side rail from lg: where the form's sections are, and what a run sends, live as the fields
        change. Below lg the list is hidden and "Each run" stays in the flow above the save row. It sits
        before the save row in the document, so the tab order runs fields, rail, save.
      */}
      <div className={styles.rail}>
        <nav className={styles.toc} aria-labelledby="mf-toc">
          <p id="mf-toc" className={contents.title}>
            On this page
          </p>
          <ol className={contents.list}>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.label}</a>
              </li>
            ))}
          </ol>
        </nav>
        <section className={`${styles.section} ${styles.run}`} aria-labelledby="mf-cost">
          <h2 id="mf-cost" className={`section-title ${styles.runTitle}`}>
            Each run
          </h2>
          <div className={styles.cost}>
            {/* Two unbreakable halves, so a narrow rail breaks the sum before "=" and nowhere else. */}
            <p className={styles.sum}>
              <span className={styles.nowrap}>
                {formatPlural(prompts.length, 'prompt')} × {formatPlural(samples, 'sample')}
              </span>{' '}
              <span className={styles.nowrap}>
                = <strong>{formatPlural(requests, 'request')}</strong>
              </span>
            </p>
            <p className={styles.note}>
              {perDay > 0
                ? `${formatPlural(perDay, 'run')} a day: ${formatPlural(requests * perDay, 'request')} a day on your key.`
                : 'Runs only when you press Run now.'}{' '}
              Replies are capped at {formatCount(cap)} output tokens, so a run bills at most {formatCount(requests * cap)} output tokens plus
              your prompts’ input tokens.
            </p>
          </div>
          {resets.length > 0 ? (
            <Callout variant="caution" size="sm" as="div">
              <p>
                You changed {resets.join(', ')}. Saving resets the baseline: earlier runs measured something else, so the next {minBaseline} runs
                calibrate and nothing can be flagged until they finish.
              </p>
            </Callout>
          ) : null}
          {rewrittenCount > 0 || removed.length > 0 ? (
            <Callout variant="caution" size="sm" as="div">
              <p>
                {[
                  rewrittenCount > 0 && `${formatPlural(rewrittenCount, 'edited prompt')} ${rewrittenCount === 1 ? 'starts' : 'start'} a new history`,
                  removed.length > 0 && `${removed.map((r) => `“${r.name}”`).join(', ')} will be removed with ${removed.length === 1 ? 'its' : 'their'} history`,
                ]
                  .filter(Boolean)
                  .join('; ')}
                .
              </p>
            </Callout>
          ) : null}
        </section>
      </div>

      <div className={styles.actions}>
        {/* Sent before the script is ready, the form would go without the prompts. */}
        <Button type="submit" loading={saving} disabled={!early.ready}>
          {saving ? 'Saving…' : monitor ? (resets.length > 0 ? 'Save and reset baseline' : 'Save changes') : 'Create monitor'}
        </Button>
        <LinkButton href={back} variant="quiet">
          Cancel
        </LinkButton>
      </div>
    </form>
  );
}

const titleId = (promptKey: string) => `mf-${promptKey}-title`;
