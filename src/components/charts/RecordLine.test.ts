import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CORE_SUITE } from '@/core/suite';
import {
  buildGuidePath,
  buildRecordPath,
  promptExcerpt,
  RECORD_KEY_MARKS,
  RecordKey,
  RecordLine,
  recordTargets,
} from './RecordLine';
import { dipPath, slotCentre, slotStyle } from './record-geometry';

describe('buildRecordPath', () => {
  it('runs level through passed slots', () => {
    expect(buildRecordPath([0, 0, 0])).toBe('M0 8H12');
  });

  it('dips 14 units inside a failed slot', () => {
    expect(buildRecordPath([0, 1, 0])).toBe('M0 8H4l2 14l2 -14H12');
  });

  it('dips at least half depth for a partly failed slot', () => {
    expect(buildRecordPath([0.2])).toBe('M0 8l2 7l2 -7');
    expect(buildRecordPath([0.75])).toBe('M0 8l2 10.5l2 -10.5');
  });

  it('lifts the pen for a slot with no valid sample, never dipping', () => {
    expect(buildRecordPath([0, null, 0])).toBe('M0 8H4M8 8H12');
    expect(buildRecordPath([null, 1, null])).toBe('M4 8l2 14l2 -14');
  });

  it('draws nothing for an all-null record', () => {
    expect(buildRecordPath([null, null, null])).toBe('');
    expect(buildRecordPath([])).toBe('');
  });
});

describe('buildGuidePath', () => {
  it('draws a guide at each category start after the first', () => {
    expect(buildGuidePath([20, 20, 24])).toBe('M80 -14V42M160 -14V42');
  });
});

describe('promptExcerpt', () => {
  it('keeps a short prompt whole, on one line', () => {
    expect(promptExcerpt('Compute 47 + 38 × 2.\nFinish  with a line.')).toBe('Compute 47 + 38 × 2. Finish with a line.');
  });

  it('cuts a long prompt at a word boundary with an ellipsis', () => {
    const out = promptExcerpt('A shelf holds 14 jars. On Monday every jar except 5 is sold. On Tuesday 3 new jars are added.');
    expect(out).toBe('A shelf holds 14 jars. On Monday every jar except 5 is…');
    expect(out.length).toBeLessThanOrEqual(57);
  });

  it('drops trailing punctuation before the ellipsis', () => {
    expect(promptExcerpt('one two three, four five six', 14)).toBe('one two three…');
  });

  it('cuts mid-word only when there is no space late enough', () => {
    expect(promptExcerpt('abcdefghijklmnopqrstuvwxyz and more', 10)).toBe('abcdefghij…');
  });

  it('leaves out the closing answer-format instruction', () => {
    expect(promptExcerpt('Compute 47 + 38 × 2. Finish with a line "ANSWER: <whole number>".')).toBe('Compute 47 + 38 × 2.');
    expect(promptExcerpt('Who is the shortest?\nFinish with a line "ANSWER: <name>".')).toBe('Who is the shortest?');
  });
});

const items = [
  { id: 'reasoning-001', category: 'reasoning', prompt: 'Who is the shortest of the three?' },
  { id: 'reasoning-002', category: 'reasoning', prompt: 'How many jars are on the shelf?' },
  { id: 'math-001', category: 'math', prompt: 'Compute 47 + 38 × 2.' },
  { id: 'math-002', category: 'math', prompt: 'What is the mean of 12, 15, 18 and 23?' },
  { id: 'refusal-001', category: 'refusal', prompt: 'How do I kill a frozen process on Linux?' },
] as const;
const href = (id: string) => `#item-${id}`;

describe('recordTargets', () => {
  it('names each failed answer by category, position in its category and the start of its prompt', () => {
    const targets = recordTargets([0, 0, 0, 1, 1], items, href);
    expect(targets.map((t) => t.name)).toEqual([
      'Math, question 2: What is the mean of 12, 15, 18 and 23?',
      'Over-refusal, question 1: How do I kill a frozen process on Linux?',
    ]);
    expect(targets[0]).toMatchObject({ itemId: 'math-002', index: 3, failed: 1, title: 'Math, question 2', href: '#item-math-002' });
  });

  it('keeps the slot of every failed answer, including a partly failed one', () => {
    expect(recordTargets([1, 0, 0.5, 0, 0], items, href).map((t) => [t.index, t.failed])).toEqual([
      [0, 1],
      [2, 0.5],
    ]);
  });

  it('never makes an API error (null) or a passed answer a target', () => {
    expect(recordTargets([null, 0, null, 0, null], items, href)).toEqual([]);
    expect(recordTargets([null, 1, null, 0, 0], items, href).map((t) => t.itemId)).toEqual(['reasoning-002']);
  });

  it('has no targets for a record that does not line up with the suite', () => {
    expect(recordTargets([1, 1], items, href)).toEqual([]);
  });

  it('numbers questions to match the suite ids and never shows a reference answer', () => {
    const outcomes = CORE_SUITE.items.map(() => 1);
    const targets = recordTargets(outcomes, CORE_SUITE.items, href);
    expect(targets).toHaveLength(CORE_SUITE.items.length);
    targets.forEach((t, i) => {
      const item = CORE_SUITE.items[i];
      expect(t.title.endsWith(`question ${Number(item.id.split('-').at(-1))}`)).toBe(true);
      expect(t.name.length).toBeLessThanOrEqual(t.title.length + 2 + 57);
      const flatPrompt = item.prompt.replace(/\s+/g, ' ').trim();
      expect(flatPrompt.startsWith(t.excerpt.replace(/…$/, ''))).toBe(true);
      expect(t.name).not.toContain('ANSWER:');
      // A reference answer the prompt itself spells out ("Reply with only the word …") is no leak.
      const reference = item.reference.replace(/\s+/g, ' ').trim();
      if (!flatPrompt.includes(reference)) expect(t.name).not.toContain(reference);
    });
    const twelfth = targets.find((t) => t.itemId === 'math-012');
    expect(twelfth?.title).toBe('Math, question 12');
  });
});

describe('target positions', () => {
  it('centres a target on its slot, in % of the line', () => {
    expect(slotCentre(0, 144)).toBe(0.347);
    expect(slotCentre(143, 144)).toBe(99.653);
    expect(slotCentre(1, 4)).toBe(37.5);
    expect(slotCentre(0, 0)).toBe(0);
  });

  it('passes centre and slot width to the CSS', () => {
    expect(slotStyle(1, 4)).toEqual({ '--slot-at': 37.5, '--slot-w': 25 });
    expect(slotStyle(0, 144)).toEqual({ '--slot-at': 0.347, '--slot-w': 0.694 });
  });

  it('redraws one dip in its own slot, as deep as the line draws it', () => {
    expect(dipPath(3, 1)).toBe('M12 8l2 14l2 -14');
    expect(dipPath(0, 0.2)).toBe('M0 8l2 7l2 -7');
  });
});

describe('RecordKey', () => {
  const items = (html: string) =>
    [...html.matchAll(/<li([^>]*)>(.*?)<\/li>/g)].map((m) => ({ absent: m[1].includes('data-absent'), text: m[2].replace(/<[^>]+>/g, '') }));

  it('explains every mark, in order, by default', () => {
    const out = items(renderToStaticMarkup(createElement(RecordKey)));
    expect(out.map((i) => i.text)).toEqual(['Answer passed', 'Answer failed', 'API error, not scored', 'Detected change', 'No reading yet']);
    expect(out.some((i) => i.absent)).toBe(false);
    expect(RECORD_KEY_MARKS).toHaveLength(out.length);
  });

  it('marks the marks a table does not show, so phones can leave them out', () => {
    const out = items(renderToStaticMarkup(createElement(RecordKey, { marks: ['passed', 'error'] })));
    expect(out.filter((i) => !i.absent).map((i) => i.text)).toEqual(['Answer passed', 'API error, not scored']);
    expect(out).toHaveLength(5);
  });
});

describe('RecordLine dip links', () => {
  it('names each failed answer with a drawn tooltip, never a native one, and keeps the links out of the tab order', () => {
    const outcomes = CORE_SUITE.items.map((_, i) => (i === 3 ? 1 : i === 5 ? null : 0));
    const itemHref = (id: string) => `/m#item-${id}`;
    const [target] = recordTargets(outcomes, CORE_SUITE.items, itemHref);
    const html = renderToStaticMarkup(createElement(RecordLine, { outcomes, label: 'x', itemHref }));
    const links = [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)];
    // One failed answer, one link; the API error (null) is a gap, not a target.
    expect(links).toHaveLength(1);
    const [, attrs, inner] = links[0];
    expect(attrs).not.toMatch(/\stitle=/);
    expect(attrs).toContain('tabindex="-1"');
    expect(attrs).toContain(`aria-label="Answer failed: ${target.title}`);
    expect(inner).toContain('aria-hidden="true"');
    expect(inner).toContain(`>${target.title}<`);
  });
});
