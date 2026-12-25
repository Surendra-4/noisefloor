import { describe, expect, it } from 'vitest';
import { checkCronSecret } from './cron-secret';

const request = (authorization?: string) => new Request('https://example.test/api/x', { headers: authorization ? { authorization } : {} });

describe('checkCronSecret', () => {
  it('is unset when the server has no secret', () => {
    expect(checkCronSecret(request('Bearer anything'), '')).toBe('unset');
    expect(checkCronSecret(request('Bearer anything'), undefined)).toBe('unset');
  });

  it('accepts only the exact bearer value', () => {
    expect(checkCronSecret(request('Bearer s3cret'), 's3cret')).toBe('ok');
    expect(checkCronSecret(request('Bearer s3cre'), 's3cret')).toBe('wrong');
    expect(checkCronSecret(request('s3cret'), 's3cret')).toBe('wrong');
    expect(checkCronSecret(request('bearer s3cret'), 's3cret')).toBe('wrong');
    expect(checkCronSecret(request(), 's3cret')).toBe('wrong');
  });
});
