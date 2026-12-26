import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ActionResult } from '@/server/accounts/result';
import { isConnectionError, orConnectionError } from './connection';

afterEach(() => vi.unstubAllGlobals());

const online = (onLine: boolean) => vi.stubGlobal('navigator', { onLine });
const send = (action: () => Promise<ActionResult>) => orConnectionError(action)(null, new FormData());
const networkFailure = async (): Promise<ActionResult> => {
  throw new TypeError('Failed to fetch');
};

describe('orConnectionError', () => {
  test('passes the previous result and the form on, and the answer back', async () => {
    online(true);
    const form = new FormData();
    form.set('email', 'a@example.com');
    const prev: ActionResult = { ok: false, error: 'before' };
    const action = vi.fn(async (): Promise<ActionResult> => ({ ok: false, error: 'Email or password is incorrect.' }));
    expect(await orConnectionError(action)(prev, form)).toEqual({ ok: false, error: 'Email or password is incorrect.' });
    expect(action).toHaveBeenCalledWith(prev, form);
  });

  test('offline when sent: a failed result that says nothing was saved', async () => {
    online(false);
    const result = await send(networkFailure);
    expect(result).toEqual({ ok: false, error: expect.stringContaining('did not reach the site and nothing was saved') });
    expect(!result.ok && isConnectionError(result.error)).toBe(true);
  });

  test('a connection lost after sending: the message does not promise that nothing was saved', async () => {
    online(true);
    const result = await send(async () => {
      online(false);
      return networkFailure();
    });
    expect(result).toEqual({ ok: false, error: expect.stringContaining('may not have been saved') });
    expect(!result.ok && isConnectionError(result.error)).toBe(true);
  });

  test('a redirect or a fault on the site is thrown on, as the same error, even while offline', async () => {
    online(false);
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/monitors;307;' });
    await expect(
      send(async () => {
        throw redirect;
      }),
    ).rejects.toBe(redirect);
  });

  test('a rejection the server worded is not a connection failure', () => {
    expect(isConnectionError('This reset link is invalid, expired or already used.')).toBe(false);
  });
});
