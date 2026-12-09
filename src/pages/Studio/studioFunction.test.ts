import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../../functions/api/studio/[[route]]';

const TEAM = 'team.cloudflareaccess.com';
const AUD = 'aud-tag';
const env = {
  GITHUB_TOKEN: 'gh-token',
  GITHUB_REPO: 'owner/repo',
  GITHUB_BRANCH: 'main',
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
};

const keys = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
);
const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };

const b64 = (data: string | Uint8Array) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...data));
const b64url = (data: string | Uint8Array) =>
  b64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function token(claims: object, key = keys.privateKey) {
  const h = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const p = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64url(new Uint8Array(sig))}`;
}

const good = () => ({
  aud: [AUD],
  iss: `https://${TEAM}`,
  exp: Math.floor(Date.now() / 1000) + 600,
  email: 'me@example.com',
});

const calls: { url: string; init?: RequestInit }[] = [];
function mockFetch() {
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.endsWith('/cdn-cgi/access/certs')) return Response.json({ keys: [jwk] });
    if (init?.method === 'PUT') return Response.json({ commit: { sha: 'abcdef1234' } });
    return Response.json({ sha: 'old-sha' });
  });
}
afterEach(() => vi.unstubAllGlobals());

const call = (route: string, init: RequestInit & { jwt?: string } = {}, e: object = env) =>
  onRequest({
    request: new Request(`https://studio.example/api/studio/${route}`, {
      ...init,
      headers: { ...(init.jwt ? { 'cf-access-jwt-assertion': init.jwt } : {}) },
    }),
    env: e,
    params: { route: [route] },
  });

describe('studio function', () => {
  it('does not exist on a site without the studio secrets (the public game)', async () => {
    mockFetch();
    const res = await call('info', { jwt: await token(good()) }, {});
    expect(res.status).toBe(404);
  });

  it('refuses requests without a valid Access token', async () => {
    mockFetch();
    expect((await call('info')).status).toBe(403);
    expect((await call('info', { jwt: await token({ ...good(), aud: ['other'] }) })).status).toBe(
      403,
    );
    expect((await call('info', { jwt: await token({ ...good(), exp: 1 }) })).status).toBe(403);
    const forged = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    expect((await call('info', { jwt: await token(good(), forged.privateKey) })).status).toBe(403);
  });

  it('commits a data file for a signed-in user', async () => {
    mockFetch();
    const jwt = await token(good());
    const info = await call('info', { jwt });
    expect(await info.json()).toMatchObject({ target: 'github', branch: 'main' });

    const res = await call('save', {
      jwt,
      method: 'POST',
      body: JSON.stringify({ path: 'ads/ads.json', text: '{ "waitMs": 1 }\n' }),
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
    const jwt = await token(good());
    for (const [path, text] of [
      ['../package.json', '{}'],
      ['ads/ads.json', 'not json'],
      ['.github/x.json', '{}'],
    ]) {
      const res = await call('save', { jwt, method: 'POST', body: JSON.stringify({ path, text }) });
      expect(res.status).toBe(400);
    }
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false);
  });
});
