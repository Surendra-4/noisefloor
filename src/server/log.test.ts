import { afterEach, describe, expect, test, vi } from 'vitest';
import { log } from './log';

afterEach(() => vi.restoreAllMocks());

describe('log', () => {
  test.each(['info', 'warn', 'error'] as const)('%s writes one JSON line: level, event, time, then the fields', (level) => {
    const spy = vi.spyOn(console, level).mockImplementation(() => {});
    log[level]('something_happened', { route: '/models', count: 2, ok: false, detail: null, note: 'two\nlines' });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = spy.mock.calls[0][0] as string;
    expect(line).not.toContain('\n');
    const entry = JSON.parse(line);
    expect(Object.keys(entry)).toEqual(['level', 'event', 'time', 'route', 'count', 'ok', 'detail', 'note']);
    expect(entry).toMatchObject({ level, event: 'something_happened', route: '/models', count: 2, ok: false, detail: null, note: 'two\nlines' });
    expect(new Date(entry.time).toISOString()).toBe(entry.time);
  });

  test('fields are optional', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    log.warn('plain');
    expect(Object.keys(JSON.parse(spy.mock.calls[0][0] as string))).toEqual(['level', 'event', 'time']);
  });
});
