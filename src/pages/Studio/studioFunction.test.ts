import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFiles, onRequest as save } from '../../../functions/api/studio/[[route]]';
import { onRequest as lock } from '../../../functions/_middleware';
import { newSession, validSession } from '../../../studio-server/auth';

const KEY = 'correct-horse-battery-staple-42';
const env = {
  STUDIO_KEY: KEY,
  GITHUB_TOKEN: 'gh-token',
  GITHUB_REPO: 'owner/repo',
  GITHUB_BRANCH: 'main',
};

const calls: { url: string; init?: RequestInit }[] = [];
/** A small GitHub: the branch, its commits' trees, and the Git Data API calls a save makes. */
function mockFetch({ moves = 0 } = {}) {
  calls.length = 0;
  let head = 'c0';
  let movesLeft = moves;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const method = init?.method ?? 'GET';
    if (url.includes('/contents/inbox/')) return new Response('PNGDATA');
    if (url.includes('/contents/inbox?'))
      return Response.json([
        { name: 'README.md', size: 300, sha: 'r', type: 'file' },
        { name: 'woman-walk.mp4', size: 5000, sha: 'v', type: 'file' },
        { name: 'avatar-man.png', size: 900, sha: 'p', type: 'file' },
      ]);
    if (url.includes('/contents/')) return Response.json({ sha: 'old-sha' });
    if (method === 'POST' && url.endsWith('/git/blobs')) return Response.json({ sha: 'blob-sha' });
    if (url.includes('/git/ref/heads/')) return Response.json({ object: { sha: head } });
    if (method === 'GET' && url.includes('/git/commits/'))
      return Response.json({ tree: { sha: `tree-of-${url.split('/').at(-1) ?? ''}` } });
    if (method === 'POST' && url.endsWith('/git/trees')) return Response.json({ sha: 'new-tree' });
    if (method === 'POST' && url.endsWith('/git/commits'))
      return Response.json({ sha: 'abcdef1234' });
    if (method === 'PATCH' && url.includes('/git/refs/heads/')) {
      if (movesLeft > 0) {
        // Another commit landed on the branch meanwhile.
        movesLeft -= 1;
        head = `c${String(moves - movesLeft)}`;
        return Response.json({ message: 'Update is not a fast forward' }, { status: 422 });
      }
      head = 'abcdef1234';
      return Response.json({ object: { sha: head } });
    }
    return Response.json({ message: 'Not Found' }, { status: 404 });
  });
}

const posted = (path: string) =>
  calls
    .filter((c) => c.init?.method === 'POST' && c.url.endsWith(path))
    .map((c) => JSON.parse(String(c.init?.body)) as Record<string, unknown>);
afterEach(() => vi.unstubAllGlobals());

const req = (path: string, init: RequestInit & { cookie?: string } = {}) =>
  new Request(`https://studio.example${path}`, {
    ...init,
    headers: { ...(init.cookie ? { cookie: `studio_session=${init.cookie}` } : {}) },
  });

const next = async () => new Response('the app');

describe('studio session', () => {
  it('signs sessions with the key and lets them expire', async () => {
    const s = await newSession(KEY);
    expect(await validSession(KEY, s)).toBe(true);
    expect(await validSession('another-key-that-is-long-enough', s)).toBe(false);
    expect(
      await validSession(
        KEY,
        s.replace(/.$/, (c) => (c === '0' ? '1' : '0')),
      ),
    ).toBe(false);
    expect(await validSession(KEY, s, Date.now() + 31 * 86_400_000)).toBe(false);
  });
});

describe('studio lock (middleware)', () => {
  it('passes the studio API through on the public game (no key), where it 404s', async () => {
    const res = await lock({ request: req('/api/studio/info'), env: {}, next });
    expect(await res.text()).toBe('the app');
  });

  it('keeps a studio deployment without its key shut', async () => {
    const res = await lock({ request: req('/studio'), env: {}, next });
    expect(res.status).toBe(503);
  });

  it('asks for the key, then lets a signed-in session through', async () => {
    const page = await lock({ request: req('/studio'), env, next });
    expect(page.status).toBe(401);
    expect(await page.text()).toContain('Enter the studio key');

    const login = await lock({
      request: new Request('https://studio.example/studio-login', {
        method: 'POST',
        body: new URLSearchParams({ key: KEY }),
      }),
      env,
      next,
    });
    expect(login.status).toBe(303);
    const cookie = /studio_session=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1];
    expect(cookie).toBeTruthy();
    expect(login.headers.get('set-cookie')).toContain('HttpOnly');

    const app = await lock({ request: req('/studio', { cookie: cookie ?? '' }), env, next });
    expect(await app.text()).toBe('the app');
  });

  it('refuses a wrong key and a forged cookie', async () => {
    const wrong = lock({
      request: new Request('https://studio.example/studio-login', {
        method: 'POST',
        body: new URLSearchParams({ key: 'guess' }),
      }),
      env,
      next,
    });
    expect((await wrong).status).toBe(401);
    const forged = await newSession('some-other-key-of-enough-length');
    const res = await lock({ request: req('/api/studio/info', { cookie: forged }), env, next });
    expect(res.status).toBe(401);
  });
});

describe('studio save function', () => {
  it('does not exist on a site without the studio secrets', async () => {
    const res = await save({
      request: req('/api/studio/info'),
      env: {},
      params: { route: ['info'] },
    });
    expect(res.status).toBe(404);
  });

  it('takes data paths one folder deep or two (translations), never outside src/data', () => {
    const one = (path: string) => () => readFiles({ path, text: '{}' });
    expect(one('ads/ads.json')()).toHaveLength(1);
    expect(one('i18n/earthquake/es.json')()).toHaveLength(1);
    for (const bad of [
      '../secrets.json',
      'i18n/../../x.json',
      'a/b/c/d.json',
      'ads.json',
      'ads/ads.ts',
    ])
      expect(one(bad), bad).toThrow('Not a data file path');
  });

  it('needs a session', async () => {
    const res = await save({ request: req('/api/studio/info'), env, params: { route: ['info'] } });
    expect(res.status).toBe(401);
  });

  it('commits a data file for a signed-in session', async () => {
    mockFetch();
    const cookie = await newSession(KEY);
    const res = await save({
      request: req('/api/studio/save', {
        cookie,
        method: 'POST',
        body: JSON.stringify({ path: 'ads/ads.json', text: '{ "waitMs": 1 }\n' }),
      }),
      env,
      params: { route: ['save'] },
    });
    expect(res.status).toBe(200);
    const [tree] = posted('/git/trees');
    expect(tree).toEqual({
      base_tree: 'tree-of-c0',
      tree: [
        {
          path: 'src/data/ads/ads.json',
          mode: '100644',
          type: 'blob',
          content: '{ "waitMs": 1 }\n',
        },
      ],
    });
    const [commit] = posted('/git/commits');
    expect(commit).toMatchObject({ tree: 'new-tree', parents: ['c0'] });
    const move = calls.find((c) => c.init?.method === 'PATCH');
    expect(move?.url).toBe('https://api.github.com/repos/owner/repo/git/refs/heads/main');
    expect(JSON.parse(String(move?.init?.body))).toEqual({ sha: 'abcdef1234', force: false });
  });

  it('commits every edited file together, in one commit', async () => {
    mockFetch();
    const res = await save({
      request: req('/api/studio/save', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify({
          files: [
            { path: 'radio/earthquake-radio.json', text: '{ "a": 1 }\n' },
            { path: 'characters/characters.json', text: '[]\n' },
            { path: 'ads/ads.json', text: '{}\n' },
          ],
        }),
      }),
      env,
      params: { route: ['save'] },
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { message: string }).message).toContain('3 files');
    const trees = posted('/git/trees');
    expect(trees).toHaveLength(1);
    expect((trees[0]?.tree as { path: string }[]).map((t) => t.path)).toEqual([
      'src/data/radio/earthquake-radio.json',
      'src/data/characters/characters.json',
      'src/data/ads/ads.json',
    ]);
    expect(posted('/git/commits')).toHaveLength(1);
    expect(String(posted('/git/commits')[0]?.message)).toContain('update 3 data files');
    expect(calls.filter((c) => c.init?.method === 'PATCH')).toHaveLength(1);
  });

  it('starts again on top of the branch when it moved meanwhile', async () => {
    mockFetch({ moves: 1 });
    const res = await save({
      request: req('/api/studio/save', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify({ path: 'ads/ads.json', text: '{}' }),
      }),
      env,
      params: { route: ['save'] },
    });
    expect(res.status).toBe(200);
    expect(posted('/git/commits').map((c) => c.parents)).toEqual([['c0'], ['c1']]);
  });

  it('saves nothing if any one file is wrong', async () => {
    mockFetch();
    const res = await save({
      request: req('/api/studio/save', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify({
          files: [
            { path: 'ads/ads.json', text: '{}' },
            { path: '../package.json', text: '{}' },
          ],
        }),
      }),
      env,
      params: { route: ['save'] },
    });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('only writes JSON data files', async () => {
    mockFetch();
    const cookie = await newSession(KEY);
    for (const [path, text] of [
      ['../package.json', '{}'],
      ['ads/ads.json', 'not json'],
      ['.github/x.json', '{}'],
    ]) {
      const res = await save({
        request: req('/api/studio/save', {
          cookie,
          method: 'POST',
          body: JSON.stringify({ path, text }),
        }),
        env,
        params: { route: ['save'] },
      });
      expect(res.status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it('cleans pasted values and retries a failed GitHub call once', async () => {
    let first = true;
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      urls.push(url);
      if (first) {
        first = false;
        return new Response('<html>error code: 520</html>', { status: 520 });
      }
      const method = init?.method ?? 'GET';
      if (url.includes('/git/ref/heads/')) return Response.json({ object: { sha: 'c0' } });
      if (method === 'GET' && url.includes('/git/commits/'))
        return Response.json({ tree: { sha: 't0' } });
      if (url.endsWith('/git/trees')) return Response.json({ sha: 't1' });
      if (url.endsWith('/git/commits')) return Response.json({ sha: 'abcdef1234' });
      return Response.json({ sha: 'old-sha' });
    });
    const res = await save({
      request: req('/api/studio/save', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify({ path: 'ads/ads.json', text: '{}' }),
      }),
      env: { ...env, GITHUB_REPO: ' https://github.com/owner/repo.git\n', GITHUB_TOKEN: '"tok" ' },
      params: { route: ['save'] },
    });
    expect(res.status).toBe(200);
    expect(urls[0]).toBe(
      'https://api.github.com/repos/owner/repo/contents/src/data/ads/ads.json?ref=main',
    );
    // The failed read, its retry, then the commit itself.
    expect(urls[1]).toBe(urls[0]);
    expect(urls.at(-1)).toBe('https://api.github.com/repos/owner/repo/git/refs/heads/main');
  });

  it('explains what GitHub said when it refuses', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ message: 'Bad credentials' }, { status: 401 }),
    );
    const res = await save({
      request: req('/api/studio/save', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify({ path: 'ads/ads.json', text: '{}' }),
      }),
      env,
      params: { route: ['save'] },
    });
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('401 Bad credentials');
    expect(body.error).toContain('wrong or expired');
  });
});

describe('studio inbox', () => {
  // The first bytes of a WebM (EBML header) and of a PNG, as base64.
  const webm = btoa(String.fromCharCode(0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0));
  const png = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0));
  const upload = async (body: object) =>
    save({
      request: req('/api/studio/inbox', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify(body),
      }),
      env,
      params: { route: ['inbox'] },
    });

  it('lists what has been uploaded, without the readme', async () => {
    mockFetch();
    const res = await save({
      request: req('/api/studio/inbox', { cookie: await newSession(KEY) }),
      env,
      params: { route: ['inbox'] },
    });
    expect(await res.json()).toEqual({
      files: [
        { name: 'woman-walk.mp4', size: 5000, sha: 'v' },
        { name: 'avatar-man.png', size: 900, sha: 'p' },
      ],
    });
  });

  it('commits the file as it is, replacing an earlier upload of the same name', async () => {
    mockFetch();
    const res = await upload({ name: 'woman-walk', base64: webm });
    expect(res.status).toBe(200);
    expect(posted('/git/blobs')).toEqual([{ content: webm, encoding: 'base64' }]);
    const [tree] = posted('/git/trees');
    expect(tree?.tree).toEqual([
      { path: 'inbox/woman-walk.webm', mode: '100644', type: 'blob', sha: 'blob-sha' },
      { path: 'inbox/woman-walk.mp4', mode: '100644', type: 'blob', sha: null },
    ]);
    expect(String(posted('/git/commits')[0]?.message)).toContain('inbox/woman-walk.webm');
  });

  it('keeps other names, and a same-type upload simply replaces the file', async () => {
    mockFetch();
    await upload({ name: 'avatar-man', base64: png });
    const [tree] = posted('/git/trees');
    expect(tree?.tree).toEqual([
      { path: 'inbox/avatar-man.png', mode: '100644', type: 'blob', sha: 'blob-sha' },
    ]);
  });

  it('takes only pictures and videos, under a plain name', async () => {
    mockFetch();
    const text = btoa('hello, this is not a picture');
    expect((await upload({ name: 'notes', base64: text })).status).toBe(400);
    expect((await upload({ name: '../src/x', base64: png })).status).toBe(400);
    expect((await upload({ name: 'Woman Walk', base64: png })).status).toBe(400);
    expect(posted('/git/trees')).toEqual([]);
  });

  it('serves an uploaded file back to the studio, raw', async () => {
    mockFetch();
    const res = await save({
      request: req('/api/studio/inbox/raw?name=shelter-base.png&v=x', {
        cookie: await newSession(KEY),
      }),
      env,
      params: { route: ['inbox', 'raw'] },
    });
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(await res.text()).toBe('PNGDATA');
    const get = calls.find((c) => c.url.includes('/contents/inbox/'));
    expect(get?.url).toBe(
      'https://api.github.com/repos/owner/repo/contents/inbox/shelter-base.png?ref=main',
    );
    expect(new Headers(get?.init?.headers).get('accept')).toBe('application/vnd.github.raw');
    const bad = await save({
      request: req('/api/studio/inbox/raw?name=../.env', { cookie: await newSession(KEY) }),
      env,
      params: { route: ['inbox', 'raw'] },
    });
    expect(bad.status).toBe(400);
  });
});

describe('studio media upload', () => {
  const bytes = (...b: number[]) => btoa(String.fromCharCode(...b, 0, 0, 0, 0, 0, 0, 0, 0));
  const webp = btoa('RIFF\0\0\0\0WEBPVP8 ');
  const mp4 = btoa('\0\0\0\x20ftypisom\0\0\0\0');
  const webm = bytes(0x1a, 0x45, 0xdf, 0xa3);
  const upload = async (body: object) =>
    save({
      request: req('/api/studio/upload', {
        cookie: await newSession(KEY),
        method: 'POST',
        body: JSON.stringify(body),
      }),
      env,
      params: { route: ['upload'] },
    });
  const puts = () =>
    calls
      .filter((c) => c.init?.method === 'PUT')
      .map((c) => c.url.replace('https://api.github.com/repos/owner/repo/contents/', ''));

  it('commits a WebP picture into its folder', async () => {
    mockFetch();
    expect((await upload({ dir: 'photos', name: 'ruins', base64: webp })).status).toBe(200);
    expect(puts()).toEqual(['src/assets/photos/ruins.webp']);
  });

  it('commits an MP4 or WebM video into videos, replacing the other format', async () => {
    mockFetch();
    expect((await upload({ dir: 'videos', name: 'quake', base64: mp4 })).status).toBe(200);
    expect(puts()).toEqual(['src/assets/videos/quake.mp4']);
    const removed = calls.filter((c) => c.init?.method === 'DELETE').map((c) => c.url);
    expect(removed).toEqual([
      'https://api.github.com/repos/owner/repo/contents/src/assets/videos/quake.webm',
    ]);
    mockFetch();
    expect((await upload({ dir: 'videos', name: 'quake', base64: webm })).status).toBe(200);
    expect(puts()).toEqual(['src/assets/videos/quake.webm']);
  });

  it('refuses the wrong kind, a bad name, an unknown folder or a file too big', async () => {
    mockFetch();
    expect((await upload({ dir: 'videos', name: 'quake', base64: webp })).status).toBe(400);
    expect((await upload({ dir: 'photos', name: 'quake', base64: mp4 })).status).toBe(400);
    expect((await upload({ dir: 'videos', name: '../x', base64: mp4 })).status).toBe(400);
    expect((await upload({ dir: 'data', name: 'x', base64: webp })).status).toBe(400);
    const big = mp4 + 'A'.repeat(20_100_000);
    const res = await upload({ dir: 'videos', name: 'long', base64: big });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/15 MB/);
    expect(puts()).toEqual([]);
  });
});
