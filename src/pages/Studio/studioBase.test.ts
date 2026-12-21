// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { onRequest as studioApi } from '../../../functions/api/studio/[[route]]';
import { onRequest as lock } from '../../../functions/_middleware';
import { forwardedPrefix, insideBase } from '../../../studio-server/base';

/**
 * The studio build served the way studio.deuxdrapeaux.eu serves it: the hub takes
 * `/shelter/<rest>`, asks the studio site for `/<rest>` with the same cookies and
 * `x-forwarded-prefix: /shelter`, and turns `Location: /x` into `/shelter/x`. Also opened on the
 * site's own address (sh-studio.pages.dev/shelter/), where the site strips the prefix itself.
 */

const KEY = 'correct-horse-battery-staple-42';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
let dist = '';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json',
};

/** Cloudflare Pages' static files: the build folder, with the SPA fallback of `_redirects`. */
const ASSETS = {
  async fetch(request: Request): Promise<Response> {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const file = join(dist, path);
    const found = await stat(file).catch(() => null);
    if (found?.isFile())
      return new Response(await readFile(file), {
        headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' },
      });
    return new Response(await readFile(join(dist, 'index.html')), {
      headers: { 'content-type': 'text/html' },
    });
  },
};

const env = {
  STUDIO_KEY: KEY,
  GITHUB_TOKEN: 'gh-token',
  GITHUB_REPO: 'owner/repo',
  GITHUB_BRANCH: 'main',
  ASSETS,
};

/** The studio site (sh-studio): its middleware, then its function or its files. */
function site(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  const api = /^\/api\/studio(?:\/(.*))?$/.exec(path);
  return lock({
    request,
    env,
    next: () =>
      api
        ? studioApi({ request, env, params: { route: (api[1] ?? '').split('/').filter(Boolean) } })
        : ASSETS.fetch(request),
  });
}

/** The hub at studio.deuxdrapeaux.eu, in front of the site. */
async function hub(path: string, init: RequestInit & { cookie?: string } = {}) {
  expect(path.startsWith('/shelter/')).toBe(true);
  const { cookie, ...rest } = init;
  const res = await site(
    new Request(`https://sh-studio.pages.dev${path.slice('/shelter'.length)}`, {
      ...rest,
      headers: {
        ...(rest.headers as Record<string, string> | undefined),
        'x-forwarded-prefix': '/shelter',
        'x-forwarded-host': 'studio.deuxdrapeaux.eu',
        ...(cookie ? { cookie } : {}),
      },
    }),
  );
  const location = res.headers.get('location');
  if (location?.startsWith('/')) {
    const out = new Response(res.body, res);
    out.headers.set('location', `/shelter${location}`);
    return out;
  }
  return res;
}

/** The site opened on its own address, without the hub. */
const direct = (path: string, init: RequestInit & { cookie?: string } = {}) => {
  const { cookie, ...rest } = init;
  return site(
    new Request(`https://sh-studio.pages.dev${path}`, {
      ...rest,
      headers: { ...(cookie ? { cookie } : {}) },
    }),
  );
};

/** A small GitHub for the Studio API calls. */
function mockGitHub() {
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://api.github.com/')) return realFetch(input, init);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/repos/owner/repo')) return Response.json({ permissions: { push: true } });
    if (url.includes('/contents/inbox?'))
      return Response.json([{ name: 'avatar-man.png', size: 900, sha: 'p', type: 'file' }]);
    if (url.includes('/contents/inbox/')) return new Response('PNGDATA');
    if (method === 'POST' && url.endsWith('/git/blobs')) return Response.json({ sha: 'blob' });
    if (url.includes('/git/ref/heads/')) return Response.json({ object: { sha: 'c0' } });
    if (method === 'GET' && url.includes('/git/commits/'))
      return Response.json({ tree: { sha: 'tree' } });
    if (method === 'POST' && url.endsWith('/git/trees')) return Response.json({ sha: 'tree2' });
    if (method === 'POST' && url.endsWith('/git/commits')) return Response.json({ sha: 'c1' });
    if (method === 'PATCH') return Response.json({ object: { sha: 'c1' } });
    return Response.json({ message: 'Not Found' }, { status: 404 });
  });
}

/** Every local URL a page names in href/src. */
const urlsIn = (html: string) =>
  [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1] ?? '')
    .filter((u) => !/^(https?:|data:|#)/.test(u));

async function signIn(via: typeof hub | typeof direct, path: string): Promise<Response> {
  return via(path, {
    method: 'POST',
    body: new URLSearchParams({ key: KEY }),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
}

beforeAll(async () => {
  dist = await mkdtemp(join(tmpdir(), 'studio-base-'));
  await build({
    root: ROOT,
    configFile: join(ROOT, 'vite.config.ts'),
    mode: 'studio',
    logLevel: 'silent',
    build: { outDir: dist, emptyOutDir: true },
  });
  mockGitHub();
}, 120_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  if (dist) await rm(dist, { recursive: true, force: true });
});

describe('the studio build under /shelter/', () => {
  it('asks for the key first, with a form that posts under the prefix', async () => {
    const res = await hub('/shelter/');
    expect(res.status).toBe(401);
    expect(await res.text()).toContain('action="/shelter/studio-login"');
  });

  it('signs in with a cookie for its own address only, and opens the Studio at the base', async () => {
    const res = await signIn(hub, '/shelter/studio-login');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/shelter/');
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^studio_session=[^;]+; Path=\/; /);
    expect(cookie).not.toMatch(/domain/i);
  });

  it('loads the page and every file it names from under the base', async () => {
    const cookie = (await signIn(hub, '/shelter/studio-login')).headers.get('set-cookie') ?? '';
    const session = cookie.split(';')[0] ?? '';
    const page = await hub('/shelter/', { cookie: session });
    expect(page.status).toBe(200);
    const html = await page.text();
    const urls = urlsIn(html);
    expect(urls.length).toBeGreaterThan(3);
    for (const url of urls) {
      expect(url.startsWith('/shelter/')).toBe(true);
      const res = await hub(url, { cookie: session });
      expect(res.status, url).toBe(200);
      expect(res.headers.get('content-type'), url).not.toBe('text/html');
    }
    // Every chunk of the build (the lazy Studio page included) answers under the base.
    for (const name of await readdir(join(dist, 'bundle'))) {
      const res = await hub(`/shelter/bundle/${name}`, { cookie: session });
      expect(res.headers.get('content-type'), name).not.toBe('text/html');
    }
    // A deep link falls back to the page (the router, with base /shelter/, takes it from there).
    expect(await (await hub('/shelter/studio', { cookie: session })).text()).toBe(html);
  });

  it('answers the Studio API under the base: info, inbox list, inbox upload, a raw file', async () => {
    const session =
      ((await signIn(hub, '/shelter/studio-login')).headers.get('set-cookie') ?? '').split(
        ';',
      )[0] ?? '';
    const info = await hub('/shelter/api/studio/info', { cookie: session });
    expect(info.status).toBe(200);
    expect(await info.json()).toMatchObject({ target: 'github', repo: 'owner/repo' });

    const list = await hub('/shelter/api/studio/inbox', { cookie: session });
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ files: [{ name: 'avatar-man.png' }] });

    const png = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0));
    const upload = await hub('/shelter/api/studio/inbox', {
      cookie: session,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ files: [{ name: 'avatar-man', base64: png }] }),
    });
    expect(upload.status).toBe(200);

    const raw = await hub('/shelter/api/studio/inbox/raw?name=avatar-man.png&v=p', {
      cookie: session,
    });
    expect(raw.status).toBe(200);

    expect((await hub('/shelter/api/studio/info')).status).toBe(401);
  });

  it('signs out to the login page under the base', async () => {
    const res = await hub('/shelter/studio-logout');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/shelter/studio-login');
    expect(res.headers.get('set-cookie')).toMatch(/^studio_session=; Path=\/; Max-Age=0/);
  });

  it('works on the site’s own address too, still asking for the key itself', async () => {
    expect((await direct('/shelter/')).status).toBe(401);
    const login = await signIn(direct, '/studio-login');
    expect(login.headers.get('location')).toBe('/shelter/');
    const session = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const root = await direct('/', { cookie: session });
    expect(root.status).toBe(302);
    expect(root.headers.get('location')).toBe('/shelter/');
    const html = await (await direct('/shelter/', { cookie: session })).text();
    for (const url of urlsIn(html))
      expect((await direct(url, { cookie: session })).headers.get('content-type'), url).not.toBe(
        'text/html',
      );
    const info = await direct('/shelter/api/studio/info', { cookie: session });
    expect(info.status).toBe(200);
    expect((await direct('/shelter/studio-logout')).headers.get('location')).toBe(
      '/shelter/studio-login',
    );
  });

  it('writes no absolute /api path into the build, registers no service worker, and is not framed', async () => {
    const bundle = join(dist, 'bundle');
    const code = (
      await Promise.all(
        (await readdir(bundle)).map((name) =>
          name.endsWith('.js') ? readFile(join(bundle, name), 'utf8') : '',
        ),
      )
    ).join('\n');
    expect(code).toContain('api/studio/');
    expect(code).not.toMatch(/["'`]\/api\/studio/);
    expect(code).not.toContain('/sw.js');
    await expect(stat(join(dist, 'sw.js'))).rejects.toThrow();
    const headers = await readFile(join(dist, '_headers'), 'utf8');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).not.toContain('frame-ancestors');
  });
});

describe('studio base helpers', () => {
  const withPrefix = (value: string) =>
    new Request('https://x.test/', { headers: { 'x-forwarded-prefix': value } });

  it('takes only a plain path as the forwarded prefix', () => {
    expect(forwardedPrefix(withPrefix('/shelter'))).toBe('/shelter');
    expect(forwardedPrefix(withPrefix('/shelter/'))).toBe('/shelter');
    expect(forwardedPrefix(withPrefix('/a"><script>'))).toBeNull();
    expect(forwardedPrefix(withPrefix('//evil.example'))).toBeNull();
    expect(forwardedPrefix(new Request('https://x.test/'))).toBeNull();
  });

  it('finds the path inside the base', () => {
    expect(insideBase('/shelter')).toBe('/');
    expect(insideBase('/shelter/')).toBe('/');
    expect(insideBase('/shelter/bundle/a.js')).toBe('/bundle/a.js');
    expect(insideBase('/shelterx')).toBeNull();
    expect(insideBase('/bundle/a.js')).toBeNull();
  });
});
