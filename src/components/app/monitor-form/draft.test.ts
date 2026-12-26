import { describe, expect, test } from 'vitest';
import { CHECK_KINDS, type CheckType } from '@/core/suite/checks';
import { keyProviders } from '@/server/accounts/keys';
import { monitorInputSchema } from '@/server/monitors/input';
import {
  afterEdit,
  draftPath,
  emptyCheck,
  errorOrder,
  firstError,
  formErrors,
  serialize,
  withFieldEdits,
  withPromptEdits,
  type DraftCheck,
  type DraftPrompt,
  type MonitorFields,
} from './draft';

/** The monitor fields as the form posts them (strings), with the prompts JSON from `serialize`. */
function posted(prompts: DraftPrompt[], fields: Record<string, string> = {}) {
  return {
    name: '',
    provider: keyProviders[0].id,
    apiModel: '',
    keyId: '',
    system: '',
    maxOutputTokens: '1024',
    samplesPerPrompt: '3',
    schedule: 'daily',
    sensitivity: 'medium',
    ...fields,
    prompts: JSON.parse(JSON.stringify(serialize(prompts).payload)),
  };
}

/** What the create and update actions return as field errors: the first message per path (as `parseMonitor` does). */
function serverErrors(input: ReturnType<typeof posted>): Record<string, string> {
  const parsed = monitorInputSchema.safeParse(input);
  const errors: Record<string, string> = {};
  if (!parsed.success) for (const issue of parsed.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}

/** A save as the form does it: serialize, validate on the server, map the errors back onto the form. */
function save(prompts: DraftPrompt[], fields?: Record<string, string>) {
  return formErrors(serverErrors(posted(prompts, fields)), prompts, serialize(prompts).hints);
}

const check = (key: string, type: CheckType, values: Record<string, string> = {}): DraftCheck => ({ ...emptyCheck(type, key), values: { ...emptyCheck(type, key).values, ...values } });
const prompt = (key: string, checks: DraftCheck[], text: Partial<Pick<DraftPrompt, 'name' | 'prompt'>> = {}): DraftPrompt => ({ key, name: '', prompt: '', checks, ...text });

describe('one save names every field that is wrong', () => {
  test('an empty new monitor: every required field at once, not only the check', () => {
    const errors = save([prompt('p0', [check('p0c0', 'contains')])]);
    expect(errors).toEqual({
      name: 'Name the monitor.',
      apiModel: 'Enter the model name the API expects.',
      keyId: 'Choose an API key.',
      'p0.name': 'Name the prompt.',
      'p0.prompt': 'Enter the prompt text.',
      'p0.p0c0.value': 'Fill this in.',
    });
  });

  test('problems only the browser sees and rules only the server knows come back together', () => {
    const p0 = prompt(
      'p0',
      [
        check('a', 'contains', { value: 'Paris' }),
        check('b', 'final_answer'),
        check('c', 'json_equals', { value: '{bad' }),
        check('d', 'regex', { pattern: '(a+)+' }),
        check('e', 'count'),
        check('f', 'json_path', { path: 'a..b', value: '1' }),
        check('g', 'number', { value: '42', tolerance: 'abc' }),
      ],
      { name: 'Capital', prompt: 'What is the capital of France?' },
    );
    const errors = save([p0], { name: 'QA', apiModel: 'halcyon-2', keyId: 'k1', samplesPerPrompt: '0' });
    expect(errors).toEqual({
      samplesPerPrompt: 'Send each prompt at least once.',
      'p0.b.accept': 'Add at least one accepted answer.',
      'p0.c.value': 'Enter valid JSON, e.g. 42, "USD", true or {"id": 1}. Text needs double quotes.',
      'p0.d.pattern': 'Nested quantifiers such as (a+)+ are not allowed.',
      'p0.e': 'Set a minimum, a maximum or both.',
      'p0.f.path': 'Use dot-separated keys, e.g. items.0.name.',
      'p0.g.tolerance': 'Enter a number.',
    });
  });

  test('a value the form cannot send as typed is always rejected by the server at that field, so its hint shows and nothing is saved without it', () => {
    // Every check type at once, each with its required boxes empty, JSON that does not parse and numbers that are not numbers.
    const checks = (Object.keys(CHECK_KINDS) as CheckType[]).map((type) =>
      check(
        type,
        type,
        Object.fromEntries(CHECK_KINDS[type].fields.filter((f) => f.input === 'json' || f.input === 'number').map((f) => [f.name, f.input === 'json' ? '{bad' : 'abc'])),
      ),
    );
    const prompts = [prompt('p0', checks, { name: 'n', prompt: 'p' })];
    const { hints } = serialize(prompts);
    const errors = save(prompts, { name: 'QA', apiModel: 'm', keyId: 'k1' });
    expect(Object.keys(hints).length).toBeGreaterThan(5);
    for (const [at, hint] of Object.entries(hints)) expect(errors[at], at).toBe(hint);
  });

  test('a number box the browser cannot read ("1-2") reports itself empty; the form words it as a number, not a blank', () => {
    const p0 = prompt('p0', [check('g', 'number')], { name: 'n', prompt: 'p' });
    const fields = { name: 'QA', apiModel: 'm', keyId: 'k1' };
    const server = serverErrors(posted([p0], fields));
    expect(server['prompts.0.checks.0.value']).toBeDefined();
    expect(formErrors(server, [p0], serialize([p0]).hints)['p0.g.value']).toBe('Fill this in.');
    expect(formErrors(server, [p0], serialize([p0], new Set(['p0.g.value'])).hints)['p0.g.value']).toBe('Enter a number.');
  });

  test('the browser only rewords an error the server raised: an unreadable optional number box gets no error of its own', () => {
    const p0 = prompt('p0', [check('g', 'number', { value: '42' })], { name: 'n', prompt: 'p' });
    const server = serverErrors(posted([p0], { name: 'QA', apiModel: 'm', keyId: 'k1' }));
    expect(formErrors(server, [p0], serialize([p0], new Set(['p0.g.tolerance'])).hints)).toEqual({});
  });

  test('every JSON field is required: an unparseable JSON value is left out, and only a required field makes the server reject the gap', () => {
    for (const kind of Object.values(CHECK_KINDS)) for (const f of kind.fields) if (f.input === 'json') expect(f.optional, `${kind.label} ${f.name}`).toBeUndefined();
  });

  test('a valid form has no errors', () => {
    const p0 = prompt('p0', [check('a', 'contains', { value: 'Paris' }), check('b', 'count', { min: '1' })], { name: 'n', prompt: 'p' });
    expect(save([p0], { name: 'QA', apiModel: 'm', keyId: 'k1' })).toEqual({});
  });
});

describe('serialize', () => {
  test('sends what it can convert, number text as typed, and leaves out empty boxes and unparseable JSON', () => {
    const { payload } = serialize([
      prompt('p0', [check('a', 'number', { value: ' 42 ', tolerance: 'x' }), check('b', 'json_equals', { value: '{bad' }), check('c', 'final_answer', { accept: 'Paris\n\n paris, france ' })]),
    ]);
    expect(payload[0].checks).toEqual([{ type: 'number', value: 42, tolerance: 'x' }, { type: 'json_equals' }, { type: 'final_answer', accept: ['Paris', 'paris, france'] }]);
  });
});

describe('draftPath', () => {
  const sent = [prompt('p0', [check('p0c0', 'contains')]), prompt('n3', [check('n4', 'contains'), check('n5', 'final_answer')])];
  test('maps index paths onto the keys the prompts and checks had when sent', () => {
    expect(draftPath('name', sent)).toBe('name');
    expect(draftPath('prompts', sent)).toBe('prompts');
    expect(draftPath('prompts.1.prompt', sent)).toBe('n3.prompt');
    expect(draftPath('prompts.1.checks', sent)).toBe('n3.checks');
    expect(draftPath('prompts.1.checks.0.value', sent)).toBe('n3.n4.value');
    expect(draftPath('prompts.1.checks.1', sent)).toBe('n3.n5');
  });
  test('a deeper path belongs to its field, and the type to the whole check', () => {
    expect(draftPath('prompts.1.checks.1.accept.2', sent)).toBe('n3.n5.accept');
    expect(draftPath('prompts.0.checks.0.type', sent)).toBe('p0.p0c0');
  });
});

describe('errors clear as their fields are edited', () => {
  const errors = {
    name: 'Name the monitor.',
    apiModel: 'Enter the model name the API expects.',
    'p1.name': 'Name the prompt.',
    'p1.c1.min': 'Use a whole number.',
    'p1.c1': 'Minimum must not exceed maximum.',
    'p1.c1.max': 'Use 100,000 or less.',
    'p1.c2.value': 'Fill this in.',
    'p10.name': 'Name the prompt.',
    'p1.checks': 'Use 20 checks or fewer.',
  };

  test('editing a field drops its error and keeps the rest', () => {
    const left = afterEdit(errors, 'name');
    expect(left.name).toBeUndefined();
    expect(Object.keys(left)).toHaveLength(Object.keys(errors).length - 1);
  });

  test('editing a check field also settles the check’s own rule, not its other fields', () => {
    expect(Object.keys(afterEdit(errors, 'p1.c1.min')).sort()).toEqual(['apiModel', 'name', 'p1.c1.max', 'p1.c2.value', 'p1.checks', 'p1.name', 'p10.name']);
  });

  test('a new check type, or a removed prompt, settles everything inside it, and only that', () => {
    expect(Object.keys(afterEdit(errors, 'p1.c1')).sort()).toEqual(['apiModel', 'name', 'p1.c2.value', 'p1.checks', 'p1.name', 'p10.name']);
    expect(Object.keys(afterEdit(errors, 'p1')).sort()).toEqual(['apiModel', 'name', 'p10.name']);
  });

  test('a list change settles the list’s error', () => {
    expect(afterEdit(errors, 'p1.checks')['p1.checks']).toBeUndefined();
  });

  test('an edit with nothing to settle returns the same object, so nothing re-renders', () => {
    expect(afterEdit(errors, 'system')).toBe(errors);
  });
});

describe('focus goes to the first field that is wrong, in document order', () => {
  const a = prompt('pa', [check('a1', 'count'), check('a2', 'json_path')]);
  const b = prompt('pb', [check('b1', 'contains')]);

  test('the monitor’s fields, then each prompt in its current order, then the schedule', () => {
    expect(firstError({ sensitivity: 'x', 'pa.a1': 'x', apiModel: 'x' }, [a, b])).toBe('apiModel');
    expect(firstError({ sensitivity: 'x', 'pb.prompt': 'x', 'pa.a2.value': 'x' }, [a, b])).toBe('pa.a2.value');
    // After moving prompt b above a.
    expect(firstError({ sensitivity: 'x', 'pb.prompt': 'x', 'pa.a2.value': 'x' }, [b, a])).toBe('pb.prompt');
    expect(firstError({ sensitivity: 'x', schedule: 'x' }, [a, b])).toBe('schedule');
  });

  test('within a prompt: name, text, each check (its type menu, then its fields in order), then the checks list', () => {
    expect(errorOrder([a])).toEqual([
      'name',
      'provider',
      'apiModel',
      'keyId',
      'system',
      'maxOutputTokens',
      'samplesPerPrompt',
      'pa.name',
      'pa.prompt',
      'pa.a1',
      'pa.a1.of',
      'pa.a1.min',
      'pa.a1.max',
      'pa.a2',
      'pa.a2.path',
      'pa.a2.value',
      'pa.checks',
      'schedule',
      'sensitivity',
    ]);
    expect(firstError({ 'pa.checks': 'x', 'pa.a2.path': 'x', 'pa.a1.max': 'x' }, [a])).toBe('pa.a1.max');
  });

  test('errors that no field shows (a stale key, the prompt list) leave focus to the summary', () => {
    expect(firstError({ prompts: 'x', 'gone.name': 'x', id: 'x' }, [a, b])).toBeUndefined();
  });

  test('the order holds for the errors a real save returns', () => {
    const p0 = prompt('p0', [check('p0c0', 'contains')], { name: 'Capital' });
    expect(firstError(save([p0], { name: 'QA' }), [p0])).toBe('apiModel');
  });
});

describe('what was entered before the script was ready is put into the form’s state', () => {
  const fields: MonitorFields = {
    name: '',
    provider: 'a',
    apiModel: '',
    keyId: 'a1',
    system: '',
    maxOutputTokens: '1024',
    samplesPerPrompt: '3',
    schedule: 'daily',
    sensitivity: 'medium',
  };
  const keys = [
    { id: 'a1', provider: 'a' },
    { id: 'a2', provider: 'a' },
    { id: 'b1', provider: 'b' },
  ];
  const settings = (edits: Record<string, string>) => withFieldEdits(fields, new Map(Object.entries(edits)), keys);

  test('settings: the edited ones change, the rest stay, and a path of another part of the form is left alone', () => {
    expect(settings({ name: 'Support bot', maxOutputTokens: '', schedule: 'hourly', keyId: 'a2', 'p0.name': 'Capital' })).toEqual({
      ...fields,
      name: 'Support bot',
      maxOutputTokens: '',
      schedule: 'hourly',
      keyId: 'a2',
    });
  });

  test('a new provider brings its own key, whatever the old provider’s key menu showed', () => {
    expect(settings({ provider: 'b', keyId: 'a2' })).toEqual({ ...fields, provider: 'b', keyId: 'b1' });
    expect(settings({ provider: 'c' })).toEqual({ ...fields, provider: 'c', keyId: '' });
  });

  test('a saved key that is no longer in the list is not swapped for another', () => {
    expect(withFieldEdits({ ...fields, keyId: 'gone' }, new Map([['name', 'QA']]), keys)).toEqual({ ...fields, keyId: 'gone', name: 'QA' });
  });

  test('prompts: each edit lands on its own box', () => {
    const before = [prompt('p0', [check('p0c0', 'contains', { value: 'Paris' }), check('p0c1', 'count')], { name: 'Capital' }), prompt('p1', [check('p1c0', 'contains')])];
    const after = withPromptEdits(before, new Map([['p0.prompt', 'What is the capital of France?'], ['p0.p0c1.min', '1'], ['p1.name', 'Sum'], ['name', 'Support bot']]));
    expect(after).toEqual([
      prompt('p0', [check('p0c0', 'contains', { value: 'Paris' }), check('p0c1', 'count', { min: '1' })], { name: 'Capital', prompt: 'What is the capital of France?' }),
      prompt('p1', [check('p1c0', 'contains')], { name: 'Sum' }),
    ]);
  });

  test('a new check type starts with its own boxes, and keeps the text of a box both types have', () => {
    const before = [prompt('p0', [check('p0c0', 'contains')])];
    const typed = (type: string) => withPromptEdits(before, new Map([['p0.p0c0', type], ['p0.p0c0.value', 'Paris']]))[0].checks;
    expect(typed('equals')).toEqual([check('p0c0', 'equals', { value: 'Paris' })]);
    expect(typed('count')).toEqual([check('p0c0', 'count')]);
  });
});
