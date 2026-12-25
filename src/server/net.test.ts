import { beforeEach, describe, expect, test, vi } from 'vitest';

const dns = vi.hoisted(() => ({ answers: {} as Record<string, string[]> }));
vi.mock('node:dns/promises', () => ({
  lookup: async (host: string) => {
    const answer = dns.answers[host];
    if (!answer) throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND' });
    return answer.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  },
}));

const { assertPublicHttpsUrl, isPublicIp, OutboundError, postToPublicUrl } = await import('./net');

beforeEach(() => {
  dns.answers = {
    'hooks.example.com': ['93.184.215.14'],
    'v6.example.com': ['2606:4700::6810:84e5'],
    'localhost': ['127.0.0.1', '::1'],
    'internal.example.com': ['10.1.2.3'],
    'mixed.example.com': ['93.184.215.14', '192.168.1.10'],
    'metadata.example.com': ['169.254.169.254'],
  };
});

describe('isPublicIp', () => {
  test.each([
    '0.0.0.0', '10.0.0.1', '100.64.0.1', '100.100.100.200', '127.0.0.1', '127.255.255.254', '169.254.169.254',
    '172.16.0.1', '172.31.255.255', '192.0.0.192', '192.0.2.1', '192.168.0.1', '198.18.0.1', '198.51.100.2',
    '203.0.113.9', '224.0.0.1', '239.255.255.250', '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '::ffff:10.0.0.1', '::ffff:169.254.169.254', '64:ff9b::a00:1', '2001:db8::1', '2002:7f00:1::1', '2001:0:4136:e378::1',
    '::127.0.0.1', '100::1', 'not-an-ip',
  ])('%s is not public', (ip) => expect(isPublicIp(ip)).toBe(false));

  test.each(['93.184.215.14', '8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700::6810:84e5', '2a00:1450:4001:80b::200e'])(
    '%s is public',
    (ip) => expect(isPublicIp(ip)).toBe(true),
  );
});

describe('assertPublicHttpsUrl', () => {
  test.each([
    ['http://hooks.example.com/x', /https/],
    ['ftp://hooks.example.com/x', /https/],
    ['hooks.example.com/x', /full URL/],
    ['https://user:pass@hooks.example.com/x', /username or password/],
    ['https://user@hooks.example.com/x', /username or password/],
    ['https://127.0.0.1/', /public/],
    ['https://2130706433/', /public/], // decimal 127.0.0.1
    ['https://0x7f000001/', /public/], // hex
    ['https://0x7f.0.0.1/', /public/],
    ['https://017700000001/', /public/], // octal
    ['https://127.1/', /public/],
    ['https://0/', /public/],
    ['https://169.254.169.254/latest/meta-data/', /public/],
    ['https://[::1]/', /public/],
    ['https://[::ffff:127.0.0.1]/', /public/],
    ['https://[::ffff:a9fe:a9fe]/', /public/],
    ['https://[fe80::1]/', /public/],
    ['https://[fd00:ec2::254]/', /public/],
    ['https://localhost/', /public/],
    ['https://internal.example.com/', /public/],
    ['https://mixed.example.com/', /public/],
    ['https://metadata.example.com/', /public/],
    ['https://nowhere.example.com/', /resolve/],
    ['https://hooks.example.com:8443/', /port \(443\)/],
    ['https://hooks.example.com:22/', /port \(443\)/],
    ['https://93.184.215.14:6379/', /port \(443\)/],
  ])('rejects %s', async (url, message) => {
    const err = await assertPublicHttpsUrl(url).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OutboundError);
    expect((err as Error).message).toMatch(message);
  });

  test.each(['https://hooks.example.com/x?y=1', 'https://v6.example.com:443/', 'https://93.184.215.14/', 'https://[2606:4700::6810:84e5]/'])(
    'accepts %s',
    async (url) => {
      await expect(assertPublicHttpsUrl(url)).resolves.toBeInstanceOf(URL);
    },
  );
});

describe('postToPublicUrl', () => {
  const init = { headers: { 'Content-Type': 'application/json' }, body: '{}' };

  test('never follows redirects', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));
    await expect(postToPublicUrl('https://hooks.example.com/x', init, fetchImpl)).rejects.toThrow(/redirect/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0] as unknown as [URL, RequestInit])[1].redirect).toBe('manual');
  });

  test('re-validates at send time', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok'));
    dns.answers['hooks.example.com'] = ['10.0.0.5'];
    await expect(postToPublicUrl('https://hooks.example.com/x', init, fetchImpl)).rejects.toThrow(/public/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('returns the status without reading the body', async () => {
    const body = new ReadableStream({ pull: () => {}, cancel: vi.fn() });
    const fetchImpl = vi.fn(async () => new Response(body, { status: 500 }));
    expect(await postToPublicUrl('https://hooks.example.com/x', init, fetchImpl)).toBe(500);
  });

  test('network failures and timeouts become plain OutboundErrors', async () => {
    const refused = vi.fn(async () => {
      throw new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED 93.184.215.14:443') });
    });
    await expect(postToPublicUrl('https://hooks.example.com/x', init, refused)).rejects.toThrow(new OutboundError('Could not connect to the endpoint.'));
    const slow = vi.fn(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });
    await expect(postToPublicUrl('https://hooks.example.com/x', init, slow)).rejects.toThrow(/did not answer within 10 seconds/);
  });
});
