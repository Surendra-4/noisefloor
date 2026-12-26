import { describe, expect, test } from 'vitest';
import { editedValue } from './useEarlyEdits';

type Control = Parameters<typeof editedValue>[0];

const input = (value: string, defaultValue: string, type = 'text') =>
  ({ type, value, defaultValue, checked: false, defaultChecked: false }) as unknown as Control;
const textarea = (value: string, defaultValue: string) => ({ type: 'textarea', value, defaultValue }) as unknown as Control;
const radio = (checked: boolean, defaultChecked: boolean) =>
  ({ type: 'radio', value: 'hourly', defaultValue: 'hourly', checked, defaultChecked }) as unknown as Control;
/** A select over `values`, showing the one at `selectedIndex`; the server marked `sent`. */
const select = (values: string[], selectedIndex: number, sent: string) =>
  ({ options: values.map((value) => ({ value, defaultSelected: value === sent })), selectedIndex }) as unknown as Control;

describe('editedValue', () => {
  test('text: the value once it differs from the one the server sent, an emptied box included', () => {
    expect(editedValue(input('Support bot', ''))).toBe('Support bot');
    expect(editedValue(input('', ''))).toBeNull();
    expect(editedValue(input('', '1024', 'number'))).toBe('');
    expect(editedValue(textarea('What is the capital of France?\nOne word.', ''))).toBe('What is the capital of France?\nOne word.');
  });

  test('a textarea’s line breaks are not an edit, however the saved text wrote them', () => {
    expect(editedValue(textarea('Be brief.\nAnswer in French.', 'Be brief.\r\nAnswer in French.'))).toBeNull();
    expect(editedValue(textarea('Be brief.\nAnswer in Spanish.', 'Be brief.\r\nAnswer in French.'))).toBe('Be brief.\nAnswer in Spanish.');
  });

  test('a radio group: only the radio now chosen in place of the server’s', () => {
    expect(editedValue(radio(true, false))).toBe('hourly');
    expect(editedValue(radio(true, true))).toBeNull();
    expect(editedValue(radio(false, true))).toBeNull();
    expect(editedValue(radio(false, false))).toBeNull();
  });

  test('a menu: the option now chosen in place of the server’s, and nothing for an empty menu', () => {
    expect(editedValue(select(['contains', 'regex'], 1, 'contains'))).toBe('regex');
    expect(editedValue(select(['contains', 'regex'], 0, 'contains'))).toBeNull();
    expect(editedValue(select([], -1, 'contains'))).toBeNull();
  });
});
