import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '@/db/client';
import { errorEvents } from '@/db/schema';
import { createTestDb } from '@/db/testing';

const shared = vi.hoisted(() => ({ getDb: (): Db => { throw new Error('no database'); } }));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb: () => shared.getDb() }));

const { POST } = await import('./route');

const valid = { name: 'TypeError', message: 'x is undefined', path: '/models' };

function post(body: unknown, { ip = '203.0.113.7', ...headers }: Record<string, string> = {}) {
  return POST(
    new Request('https://site.example/api/client-errors', {
      method: 'POST',
      headers: { host: 'site.example', origin: 'https://site.example', 'x-real-ip': ip, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

let db: Db;
const rows = () => db.select().from(errorEvents);

beforeEach(async () => {
  db = await createTestDb();
  shared.getDb = () => db;
  vi.stubEnv('OPS_WEBHOOK_URL', 'https://hooks.example.com/x');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
  for (const level of ['warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/client-errors', () => {
  test('stores a report from this site', async () => {
    expect((await post(valid)).status).toBe(204);
    expect(await rows()).toEqual([expect.objectContaining({ kind: 'client', source: '/models', summary: 'TypeError: x is undefined', count: 1 })]);
  });

  test.each([
    ['another site', { origin: 'https://evil.example' }],
    ['an opaque origin', { origin: 'null' }],
    ['this host as a prefix', { origin: 'https://site.example.evil.example' }],
  ])('ignores %s, with the same answer', async (_, headers) => {
    expect((await post(valid, headers)).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });

  test('behind a proxy, the forwarded host is the one that counts', async () => {
    await post(valid, { host: 'internal.example', 'x-forwarded-host': 'site.example, internal.example' });
    expect(await rows()).toHaveLength(1);
    await post(valid, { 'x-forwarded-host': 'other.example' });
    expect((await rows())[0].count).toBe(1);
  });

  test('ignores a request with no Origin', async () => {
    const request = new Request('https://site.example/api/client-errors', { method: 'POST', headers: { host: 'site.example' }, body: JSON.stringify(valid) });
    expect((await POST(request)).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });

  test('ignores a body over 2 KB, counted in bytes, and stops reading it', async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const init = { method: 'POST', headers: { host: 'site.example', origin: 'https://site.example', 'content-length': '10' }, body: endless, duplex: 'half' };
    expect((await POST(new Request('https://site.example/api/client-errors', init))).status).toBe(204);
    expect(pulled).toBeLessThan(6);
    expect((await post({ ...valid, padding: 'é'.repeat(1000) })).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });

  test.each([['not JSON', '{'], ['an empty body', ''], ['null', 'null'], ['missing fields', { name: 'Error' }], ['the wrong types', { ...valid, message: { a: 1 } }], ['a path that is not one', { ...valid, path: 'https://evil.example' }]])(
    'ignores %s',
    async (_, body) => {
      expect((await post(body)).status).toBe(204);
      expect(await rows()).toHaveLength(0);
      expect(console.error).not.toHaveBeenCalled();
    },
  );

  test('stores one short clean line: no control characters, query string, email address or account ids', async () => {
    await post({
      name: 'Error',
      message: `bad\u001b[31m value\n\u202egnp.exe reader@example.com ${'x'.repeat(500)}`,
      path: '/monitors/0b5c1c1e-6a1f-4f0e-9a55-3f0d5a0f7c11/edit?token=secret#part',
    });
    const [row] = await rows();
    expect(row.source).toBe('/monitors/[id]/edit');
    expect(row.summary).toMatch(/^Error: bad \[31m value gnp\.exe \[email\] x+$/);
    expect(row.summary).toHaveLength(200);
  });

  test('the log line leaves the message out', async () => {
    await post({ ...valid, message: 'typed by the visitor' });
    const line = vi.mocked(console.warn).mock.calls[0][0] as string;
    expect(JSON.parse(line)).toMatchObject({ event: 'client_error', path: '/models' });
    expect(line).not.toContain('typed');
  });

  test('takes ten reports an hour from one client, and still hears others', async () => {
    for (let i = 0; i < 12; i++) expect((await post(valid)).status).toBe(204);
    expect((await rows())[0].count).toBe(10);
    await post(valid, { ip: '198.51.100.4' });
    expect((await rows())[0].count).toBe(11);
  });

  test('made-up errors cannot flood or write to the owner: one fixed message in six hours', async () => {
    for (let i = 0; i < 5; i++) await post({ ...valid, message: `<!channel> number ${i}` }, { ip: `198.51.100.${i}` });
    expect(await rows()).toHaveLength(5);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(fetch).mock.calls[0][1]?.body)).not.toMatch(/channel|number|models/);
  });

  test('answers 204 when the database is down, and logs why', async () => {
    shared.getDb = () => { throw new Error('no database'); };
    expect((await post(valid)).status).toBe(204);
    expect(JSON.parse(vi.mocked(console.error).mock.calls[0][0])).toMatchObject({ event: 'client_error_not_recorded' });
  });
});
