import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/*
 * Who may call what on the server. All of it is found on disk, so a new file cannot be forgotten.
 *
 * - Route handlers (every `route` file) and server actions (every 'use server' file): each must be named
 *   below with its rule, or the test fails. The guarded ones are then called without credentials.
 * - The signed-in area (`app/monitors` and `app/account`, also inside a route group or a slot): every page,
 *   layout, template, default, route handler and metadata file (share images, icons, sitemaps) must ask for
 *   the session's user, and every server file there must pass that user to each function it hands the
 *   database. This part reads the source; it does not render the pages.
 *
 * Not covered: pages and metadata files outside those two folders, which are taken to be public (the
 * password-reset page is one: the token in its link is the credential), and what a function does with
 * the user it is given, which is tested beside it and in src/server/cross-user.test.ts.
 */

/** Anyone may call it, for the reason given. */
interface Open {
  open: string;
}
/**
 * 'cron secret' is `Authorization: Bearer $CRON_SECRET`: 401 without it, 503 when the server has none. No
 * handler relies on a session; the first one that does needs a rule here and a test that it refuses.
 */
type RouteRule = Open | 'cron secret';
/** 'session' is a signed-in user: a visitor without one is sent to sign in and nothing happens. */
type ActionRule = Open | 'session';

const READ_API: Open = { open: 'the public read API: published measurements, cached' };
const TEXT_TWIN: Open = { open: 'published facts as text, for agents and feed readers' };
const NO_SUCH_ENDPOINT: Open = { open: 'answers 404 and reads nothing' };

const ROUTES: Record<string, RouteRule> = {
  'GET /api/cron/daily-run': 'cron secret',
  'GET /api/ops/self-test': 'cron secret',
  'POST /api/revalidate': 'cron secret',
  'GET /api/health': { open: 'uptime checks: says whether the database answers and the last run day' },
  'POST /api/client-errors': { open: 'error reports from visitors’ browsers, who have no account; the handler limits rate and size' },
  'GET /api/v1/models': READ_API,
  'GET /api/v1/models/[provider]/[model]': READ_API,
  'GET /api/v1/changes': READ_API,
  'GET /api/v1/[[...path]]': NO_SUCH_ENDPOINT,
  'POST /api/v1/[[...path]]': NO_SUCH_ENDPOINT,
  'PUT /api/v1/[[...path]]': NO_SUCH_ENDPOINT,
  'PATCH /api/v1/[[...path]]': NO_SUCH_ENDPOINT,
  'DELETE /api/v1/[[...path]]': NO_SUCH_ENDPOINT,
  'GET /changes.xml': TEXT_TWIN,
  'GET /llms.txt': TEXT_TWIN,
  'GET /models.md': TEXT_TWIN,
  'GET /models/[provider]/[model]/latest.md': TEXT_TWIN,
  'GET /pricing.md': TEXT_TWIN,
};

const ACTIONS: Record<string, ActionRule> = {
  'auth/actions signUp': { open: 'creates the account; limited per IP and per address' },
  'auth/actions logIn': { open: 'creates the session; limited per IP and per address' },
  'auth/actions logOut': { open: 'ends only the session named by the caller’s own cookie' },
  'auth/actions requestPasswordReset': { open: 'for people who cannot sign in; limited per IP and per address' },
  'auth/actions resetPassword': { open: 'the single-use token from the email is the credential' },
  'auth/actions verifyEmail': { open: 'the single-use token from the email and the password are the credentials' },
  'auth/actions resendVerification': 'session',
  'auth/actions changePassword': 'session',
  'auth/actions deleteAccount': 'session',
  'accounts/actions addProviderKey': 'session',
  'accounts/actions deleteProviderKey': 'session',
  'accounts/actions addChannel': 'session',
  'accounts/actions deleteChannel': 'session',
  'accounts/actions sendTestAlert': 'session',
  'monitors/actions createMonitor': 'session',
  'monitors/actions updateMonitor': 'session',
  'monitors/actions deleteMonitor': 'session',
  'monitors/actions setMonitorStatus': 'session',
  'monitors/actions resetBaseline': 'session',
  'monitors/actions runMonitorNow': 'session',
};

const { getDb, revalidateTag } = vi.hoisted(() => ({
  getDb: vi.fn(() => {
    throw new Error('the database was reached');
  }),
  revalidateTag: vi.fn(),
}));
vi.mock('@/db/client', async (original) => ({ ...(await original<typeof import('@/db/client')>()), getDb }));
vi.mock('next/cache', async (original) => ({ ...(await original<typeof import('next/cache')>()), revalidateTag }));
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), connection: async () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: 'noisefloor.test' }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const SRC = join(process.cwd(), 'src');
const files = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.[jt]sx?$/.test(f.name) && !/\.test\.[jt]sx?$/.test(f.name))
  .map((f) => join(f.parentPath, f.name));
const read = (file: string) => readFileSync(file, 'utf8');
const load = (file: string) => import(/* @vite-ignore */ file) as Promise<Record<string, unknown>>;

type Handler = (...args: unknown[]) => Promise<unknown>;
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

const routes = new Map<string, Handler>();
for (const file of files.filter((f) => /\/route\.[jt]sx?$/.test(f))) {
  const path = `/${relative(join(SRC, 'app'), file).replace(/\/?route\.[jt]sx?$/, '')}`;
  for (const [name, value] of Object.entries(await load(file))) {
    if (METHODS.includes(name)) routes.set(`${name} ${path}`, value as Handler);
  }
}

/** Whether a file starts with the directive; it counts only as the first statement, after comments at most. */
const startsWith = (directive: string, source: string) => source.replace(/^(?:\s|\/\/.*\n|\/\*[\s\S]*?\*\/)*/, '').search(`(['"])${directive}\\1`) === 0;
const isActionFile = (source: string) => startsWith('use server', source);

const actions = new Map<string, Handler>();
for (const file of files.filter((f) => isActionFile(read(f)))) {
  const where = relative(join(SRC, 'server'), file).replace(/\.[jt]sx?$/, '');
  for (const [name, value] of Object.entries(await load(file))) actions.set(`${where} ${name}`, value as Handler);
}

const guardedBy = (rule: string, map: Record<string, unknown>) => Object.keys(map).filter((name) => map[name] === rule);

describe('every entry point has a rule', () => {
  test('route handlers', () => {
    expect([...routes.keys()].sort()).toEqual(Object.keys(ROUTES).sort());
  });

  test('server actions', () => {
    expect([...actions.keys()].sort()).toEqual(Object.keys(ACTIONS).sort());
  });

  test('no action is defined inline, where the map above would not see it', () => {
    const inline = files.filter((f) => /(['"])use server\1/.test(read(f)) && !isActionFile(read(f)));
    expect(inline.map((f) => relative(SRC, f))).toEqual([]);
  });
});

describe('routes behind the cron secret', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubEnv('CRON_SECRET', 's3cret');
    // Set, so only the missing secret can be what stops the call.
    vi.stubEnv('GITHUB_DISPATCH_TOKEN', 'token');
    vi.stubEnv('GITHUB_DISPATCH_REPO', 'owner/repo');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const call = async (name: string, authorization?: string) =>
    (await routes.get(name)!(new Request('https://noisefloor.test/x', { method: name.split(' ')[0], headers: authorization ? { authorization } : {} }))) as Response;

  test.each(guardedBy('cron secret', ROUTES))('%s does nothing without the secret', async (name) => {
    expect((await call(name)).status).toBe(401);
    expect((await call(name, 'Bearer wrong')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await call(name, 'Bearer ')).status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe('actions that need a session', () => {
  test.each(guardedBy('session', ACTIONS))('%s sends a visitor without one to sign in, before reading anything', async (name) => {
    await expect(actions.get(name)!(null, new FormData())).rejects.toThrow(/^redirect \/login\?/);
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe('the signed-in area', () => {
  /** The path under `app` without route groups `(name)` and slots `@name`, which are not in the URL. */
  const urlPath = (file: string) => relative(join(SRC, 'app'), file).replace(/(?:\([^/]*\)|@[^/]*)\//g, '');
  const server = files.filter((f) => /^(?:monitors|account)\//.test(urlPath(f)) && !startsWith('use client', read(f)));
  // The files Next.js calls by name for a request. Images may be numbered: opengraph-image2.tsx.
  const ENTRY = /\/(?:page|layout|template|default|route|sitemap|robots|manifest|(?:opengraph-image|twitter-image|icon|apple-icon)\d*)\.[jt]sx?$/;
  const entries = server.filter((f) => ENTRY.test(f)).map((f) => relative(SRC, f));

  test('a client component is never the entry file, where it could not check anything', () => {
    const client = files.filter((f) => /^(?:monitors|account)\//.test(urlPath(f)) && ENTRY.test(f) && startsWith('use client', read(f)));
    expect(client.map((f) => relative(SRC, f))).toEqual([]);
  });

  test.each(entries)('%s asks for the session’s user itself, whatever the proxy did', (entry) => {
    expect(read(join(SRC, entry))).toMatch(/const user = await requireUser\(/);
  });

  test('every function handed the database is handed the session’s user with it', () => {
    // `load(db, user.id)`, and not `load(db)` or `load(db, id)`. A parameter list, `(db: Db, ...)`, is not a call.
    const calls = server.flatMap((f) =>
      [...read(f).replaceAll('getDb()', 'db').matchAll(/\w+\(\s*db\b(?!:)(?:\s*,\s*([\w.]+))?/g)].map(([call, second]) => ({ file: relative(SRC, f), call, second })),
    );
    expect(calls.length).toBeGreaterThan(8);
    // `userId` is monitorFormProps' own parameter, which its callers fill with `user.id`.
    expect(calls.filter((c) => c.second !== 'user.id' && c.second !== 'userId')).toEqual([]);
  });

  test('none of its files queries the database directly, or names it something the test above would not see', () => {
    const direct = server.filter((f) => /from '@\/db\/schema'|\b(?:db|getDb\(\))\.\w|\b(?!db\b)\w+\s*=\s*getDb\(\)/.test(read(f)));
    expect(direct.map((f) => relative(SRC, f))).toEqual([]);
  });
});
