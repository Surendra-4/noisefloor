import { describe, expect, it } from 'vitest';
import { UserError, attempt } from './result';

class FieldError extends UserError {
  override readonly field = 'url';
}

describe('attempt', () => {
  it('returns the value when the call succeeds', async () => {
    expect(await attempt(async () => 7)).toEqual({ value: 7 });
  });

  it('turns a UserError into a form-level failure', async () => {
    const { failure } = await attempt(async () => {
      throw new UserError('You already have this channel.');
    });
    expect(failure).toEqual({ ok: false, error: 'You already have this channel.' });
  });

  it('puts the message on the field when the error names one', async () => {
    const { failure } = await attempt(async () => {
      throw new FieldError('Use an https address.');
    });
    expect(failure).toEqual({ ok: false, error: 'Check the highlighted fields.', fieldErrors: { url: 'Use an https address.' } });
  });

  it('lets anything that is not a UserError propagate', async () => {
    await expect(
      attempt(async () => {
        throw new TypeError('bug');
      }),
    ).rejects.toThrow('bug');
  });
});
