import { describe, expect, it } from 'vitest';
import { markdownTable } from './markdown';

describe('markdownTable', () => {
  it('writes the header, the rule and one line per row; a cell cannot end early and is never empty', () => {
    expect(
      markdownTable(
        ['Name', 'Value'],
        [
          ['a | b', 'two\nlines'],
          ['c', ''],
        ],
      ),
    ).toBe('| Name | Value |\n| --- | --- |\n| a \\| b | two lines |\n| c | – |');
  });
});
