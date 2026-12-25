import { describe, expect, it } from 'vitest';
import { isStepKey, SelectCommitter, type KeyPress } from './useCommittedSelect';

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({ key, altKey: false, ctrlKey: false, metaKey: false, ...mods });

/** A committer whose "next timer" runs only when the test says so. */
function committer() {
  const queued: Array<() => void> = [];
  const c = new SelectCommitter((fn) => queued.push(fn));
  return { c, nextTask: () => queued.splice(0).forEach((fn) => fn()) };
}

describe('isStepKey', () => {
  it('counts the keys that move a closed select', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'p', 'Q', '3']) {
      expect(isStepKey(press(key)), key).toBe(true);
    }
  });

  it('leaves out the keys that open the list, commit or leave', () => {
    for (const p of [press(' '), press('Enter'), press('Tab'), press('Escape'), press('ArrowDown', { altKey: true }), press('a', { ctrlKey: true }), press('a', { metaKey: true })]) {
      expect(isStepKey(p), JSON.stringify(p)).toBe(false);
    }
  });
});

describe('SelectCommitter', () => {
  it('holds a change caused by an arrow key, and commits on Enter', () => {
    const { c, nextTask } = committer();
    expect(c.keyDown(press('ArrowDown'))).toBe(false);
    expect(c.changeCommits()).toBe(false);
    nextTask();
    expect(c.keyDown(press('ArrowDown'))).toBe(false);
    expect(c.changeCommits()).toBe(false);
    nextTask();
    expect(c.keyDown(press('Enter'))).toBe(true);
  });

  it('commits a change with no step key in the same task: a pick from the open list', () => {
    const { c, nextTask } = committer();
    expect(c.changeCommits()).toBe(true);
    // Space opens the list; the pick arrives later.
    c.keyDown(press(' '));
    expect(c.changeCommits()).toBe(true);
    // An arrow that opened the list (macOS) is over by the time the pick arrives.
    c.keyDown(press('ArrowDown'));
    nextTask();
    expect(c.changeCommits()).toBe(true);
  });

  it('sends a value once, never the one in force, and again after the value in force changes', () => {
    const { c } = committer();
    expect(c.shouldSend('name', 'name')).toBe(false);
    expect(c.shouldSend('quality', 'name')).toBe(true);
    // A blur or Enter while that navigation is under way does not send it twice.
    expect(c.shouldSend('quality', 'name')).toBe(false);
    c.settled();
    // Back on the old URL (history), the same pick is sent again.
    expect(c.shouldSend('quality', 'name')).toBe(true);
  });
});
