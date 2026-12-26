import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { errorDigest, reportClientError } from './report';

beforeEach(() => {
  vi.stubGlobal('window', { location: { pathname: '/models' } });
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
});
afterEach(() => vi.unstubAllGlobals());

const sent = () => JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));

describe('reportClientError', () => {
  test('sends the name, a short message and the path; a failed request is ignored', async () => {
    reportClientError(new RangeError('m'.repeat(5000)));
    expect(vi.mocked(fetch).mock.calls[0]).toEqual(['/api/client-errors', expect.objectContaining({ method: 'POST', keepalive: true })]);
    expect(sent()).toEqual({ name: 'RangeError', message: 'm'.repeat(200), path: '/models' });
  });

  test('a thrown value that is not an error is named by its type', () => {
    reportClientError('oops');
    expect(sent()).toEqual({ name: 'non-error thrown', message: 'string', path: '/models' });
  });

  test('an error thrown on the server is not sent: the server has recorded it', () => {
    reportClientError(Object.assign(new Error('hidden'), { digest: '12345' }));
    expect(fetch).not.toHaveBeenCalled();
  });
});

test('errorDigest reads the reference of a server error only', () => {
  expect(errorDigest(Object.assign(new Error('x'), { digest: '12345' }))).toBe('12345');
  for (const value of [new Error('x'), 'text', null, undefined]) expect(errorDigest(value)).toBeUndefined();
});
