/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { onRequest as lock } from '../../../functions/_middleware';
import {
  clearSessionCookies,
  cookieDomain,
  newSession,
  readCookies,
  sessionCookie,
  signedIn,
} from '../../../studio-server/auth';
import { STUDIO_FRAME_ANCESTORS, studioHeaders } from '../../../studio-server/headers';

const KEY = 'correct-horse-battery-staple-42';
const env = { STUDIO_KEY: KEY };
const next = async () => new Response('the app');

const login = (host: string) =>
  lock({
    request: new Request(`https://${host}/studio-login`, {
      method: 'POST',
      body: new URLSearchParams({ key: KEY }),
    }),
    env,
    next,
  });

const withCookies = (host: string, cookies: string) =>
  new Request(`https://${host}/studio`, { headers: { cookie: cookies } });

describe('studio session shared across deuxdrapeaux.eu', () => {
  it('scopes the cookie to deuxdrapeaux.eu on that domain and its subdomains only', () => {
    expect(cookieDomain('deuxdrapeaux.eu')).toBe('deuxdrapeaux.eu');
    expect(cookieDomain('studio.deuxdrapeaux.eu')).toBe('deuxdrapeaux.eu');
    expect(cookieDomain('studio-trail.deuxdrapeaux.eu')).toBe('deuxdrapeaux.eu');
    expect(cookieDomain('Sh-Studio.DeuxDrapeaux.eu')).toBe('deuxdrapeaux.eu');
    expect(cookieDomain('sh-studio.pages.dev')).toBeUndefined();
    expect(cookieDomain('evildeuxdrapeaux.eu')).toBeUndefined();
    expect(cookieDomain('deuxdrapeaux.eu.example.com')).toBeUndefined();
    expect(cookieDomain('localhost')).toBeUndefined();
  });

  it('keeps name, format and lifetime, adding only the Domain', () => {
    expect(sessionCookie('v', 100, 'deuxdrapeaux.eu')).toBe(
      'studio_session=v; Path=/; Domain=deuxdrapeaux.eu; Max-Age=100; HttpOnly; Secure; SameSite=Strict',
    );
    expect(sessionCookie('v', 100)).toBe(
      'studio_session=v; Path=/; Max-Age=100; HttpOnly; Secure; SameSite=Strict',
    );
  });

  it('signs in on a deuxdrapeaux.eu host with a Domain cookie of 30 days', async () => {
    const res = await login('studio-trail.deuxdrapeaux.eu');
    expect(res.status).toBe(303);
    const set = res.headers.get('set-cookie') ?? '';
    expect(set).toContain('; Domain=deuxdrapeaux.eu;');
    expect(set).toContain(`Max-Age=${String(30 * 86400)}`);
    const value = /studio_session=([^;]+)/.exec(set)?.[1] ?? '';
    // The same session opens the studio on another subdomain.
    const app = await lock({
      request: withCookies('studio.deuxdrapeaux.eu', `studio_session=${value}`),
      env,
      next,
    });
    expect(await app.text()).toBe('the app');
  });

  it('keeps a host-only cookie elsewhere', async () => {
    const set = (await login('sh-studio.pages.dev')).headers.get('set-cookie') ?? '';
    expect(set).toContain('studio_session=');
    expect(set).not.toContain('Domain=');
  });

  it('accepts any valid studio_session when the browser sends several', async () => {
    const good = await newSession(KEY);
    const old = 'expired.0000';
    const req = withCookies(
      'studio.deuxdrapeaux.eu',
      `other=1; studio_session=${old}; studio_session=${good}`,
    );
    expect(readCookies(req, 'studio_session')).toEqual([old, good]);
    expect(await signedIn(req, KEY)).toBe(true);
    expect(
      await signedIn(withCookies('studio.deuxdrapeaux.eu', `studio_session=${old}`), KEY),
    ).toBe(false);
    expect(await signedIn(withCookies('studio.deuxdrapeaux.eu', ''), KEY)).toBe(false);
  });

  it('signs out by clearing the cookie with and without Domain', async () => {
    expect(clearSessionCookies('studio.deuxdrapeaux.eu')).toEqual([
      'studio_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict',
      'studio_session=; Path=/; Domain=deuxdrapeaux.eu; Max-Age=0; HttpOnly; Secure; SameSite=Strict',
    ]);
    const res = await lock({
      request: new Request('https://studio-trail.deuxdrapeaux.eu/studio-logout'),
      env,
      next,
    });
    expect(res.status).toBe(303);
    const cleared = res.headers.getSetCookie();
    expect(cleared).toHaveLength(2);
    expect(cleared.every((c) => c.includes('Max-Age=0'))).toBe(true);
    expect(cleared.filter((c) => c.includes('Domain=deuxdrapeaux.eu'))).toHaveLength(1);
    // Elsewhere only the host-only cookie exists.
    expect(clearSessionCookies('sh-studio.pages.dev')).toHaveLength(1);
  });
});

describe('studio framing', () => {
  const publicHeaders = readFileSync(
    fileURLToPath(new URL('../../../public/_headers', import.meta.url)),
    'utf8',
  );

  it('keeps DENY in the public game', () => {
    expect(publicHeaders).toContain('X-Frame-Options: DENY');
    expect(publicHeaders).not.toContain('frame-ancestors');
  });

  it('lets studio.deuxdrapeaux.eu frame the studio build instead of DENY', () => {
    const studio = studioHeaders(publicHeaders);
    expect(studio).not.toContain('X-Frame-Options');
    expect(studio).toContain(`  ${STUDIO_FRAME_ANCESTORS}\n`);
    expect(STUDIO_FRAME_ANCESTORS).toBe(
      "Content-Security-Policy: frame-ancestors 'self' https://studio.deuxdrapeaux.eu",
    );
    // Everything else stays.
    expect(studio.replace(STUDIO_FRAME_ANCESTORS, 'X-Frame-Options: DENY')).toBe(publicHeaders);
  });
});
