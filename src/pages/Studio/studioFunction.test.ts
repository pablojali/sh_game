import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest as save } from '../../../functions/api/studio/[[route]]';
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
function mockFetch() {
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (init?.method === 'PUT') return Response.json({ commit: { sha: 'abcdef1234' } });
    return Response.json({ sha: 'old-sha' });
  });
}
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
    const put = calls.find((c) => c.init?.method === 'PUT');
    expect(put?.url).toBe('https://api.github.com/repos/owner/repo/contents/src/data/ads/ads.json');
    const body = JSON.parse(String(put?.init?.body)) as { content: string; sha: string };
    expect(atob(body.content)).toBe('{ "waitMs": 1 }\n');
    expect(body.sha).toBe('old-sha');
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
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false);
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
      if (init?.method === 'PUT') return Response.json({ commit: { sha: 'abcdef1234' } });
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
    expect(urls).toHaveLength(3);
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
