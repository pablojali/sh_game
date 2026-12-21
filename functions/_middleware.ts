import {
  MIN_KEY_LENGTH,
  newSession,
  sameSecret,
  sessionCookie,
  signedIn,
} from '../studio-server/auth';
import { STUDIO_BASE, forwardedPrefix, insideBase } from '../studio-server/base';
import { onRequest as studioApi } from './api/studio/[[route]]';

/**
 * The lock on the private studio site: every request needs a session, which you get by entering
 * the key (the STUDIO_KEY secret of the studio Pages project). The public build's `_routes.json`
 * sends only `/api/studio/*` to functions, so on the public game this runs for nothing else. A
 * studio deployment without STUDIO_KEY (a first deploy, a preview) is shut rather than open.
 *
 * The studio build lives under STUDIO_BASE (`/shelter/`). The hub at studio.deuxdrapeaux.eu
 * strips that prefix before it asks this site (and says so in `x-forwarded-prefix`); opened
 * directly on its own address, the site gets the prefix in the path and serves it here.
 */

interface Env {
  STUDIO_KEY?: string;
  /** The site's static files (Cloudflare Pages). */
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
}

interface Context {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}

const PRIVATE = {
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
};

export async function onRequest({ request, env, next }: Context): Promise<Response> {
  const key = env.STUDIO_KEY;
  const url = new URL(request.url);
  // Opened directly (no hub): `/shelter/x` is `/x` of this site.
  const inner = insideBase(url.pathname);
  const path = inner ?? url.pathname;
  if (!key) {
    // The public game routes only the studio API here (see its _routes.json), which then 404s.
    // Anything else means this is the studio site without its key: stay shut.
    if (url.pathname.startsWith('/api/studio/')) return next();
    return new Response('Studio key not configured (set STUDIO_KEY and redeploy).', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE },
    });
  }

  const prefix = forwardedPrefix(request);
  if (path === '/studio-login' && request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    const entered = form?.get('key');
    const ok =
      key.length >= MIN_KEY_LENGTH &&
      typeof entered === 'string' &&
      (await sameSecret(entered, key));
    if (!ok) {
      // Slow down guessing.
      await new Promise((r) => setTimeout(r, 1500));
      return loginPage(key.length < MIN_KEY_LENGTH ? 'short' : 'wrong', 401, prefix);
    }
    // Behind the hub, `/` (the hub makes it `/shelter/`); on its own address, the base.
    return new Response(null, {
      status: 303,
      headers: {
        location: prefix === null ? STUDIO_BASE : '/',
        'set-cookie': sessionCookie(await newSession(key)),
        ...PRIVATE,
      },
    });
  }
  if (path === '/studio-logout') {
    return new Response(null, {
      status: 303,
      headers: {
        location: prefix === null ? `${STUDIO_BASE}studio-login` : '/studio-login',
        'set-cookie': sessionCookie('', 0),
        ...PRIVATE,
      },
    });
  }

  if (!(await signedIn(request, key))) {
    if (path.startsWith('/api/'))
      return Response.json({ error: 'Sign in first.' }, { status: 401, headers: PRIVATE });
    return loginPage(null, 401, prefix);
  }
  // On its own address, the root opens the Studio at its base (behind the hub `/` is the base).
  if (prefix === null && inner === null && url.pathname === '/')
    return new Response(null, { status: 302, headers: { location: STUDIO_BASE, ...PRIVATE } });
  const res = inner === null ? await next() : await serveInner(request, env, url, inner);
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', PRIVATE['x-robots-tag']);
  return out;
}

/** A request to `/shelter/<rest>` on the site's own address, answered as `/<rest>`. */
async function serveInner(request: Request, env: Env, url: URL, inner: string): Promise<Response> {
  const target = new URL(inner + url.search, url);
  const forwarded = new Request(target, request);
  const api = /^\/api\/studio(?:\/(.*))?$/.exec(inner);
  if (api) {
    const route = (api[1] ?? '').split('/').filter(Boolean);
    return studioApi({ request: forwarded, env, params: { route } });
  }
  if (!env.ASSETS) return new Response('Not found', { status: 404, headers: PRIVATE });
  return env.ASSETS.fetch(forwarded);
}

function loginPage(
  error: 'wrong' | 'short' | null,
  status: number,
  prefix: string | null,
): Response {
  const message =
    error === 'wrong'
      ? '<p class="err">Wrong key.</p>'
      : error === 'short'
        ? `<p class="err">STUDIO_KEY is too short: use at least ${String(MIN_KEY_LENGTH)} characters.</p>`
        : '';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Studio · sign in</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1012;color:#e4e1da;font:15px system-ui,sans-serif}
  form{display:flex;flex-direction:column;gap:12px;width:min(340px,90vw);padding:28px;background:#16181b;border:1px solid #2a2e33;border-radius:8px}
  h1{margin:0;font-size:18px;letter-spacing:.08em;text-transform:uppercase;color:#d98a2b}
  p{margin:0;color:#a3a6aa;font-size:13px}
  input{padding:10px;font:inherit;color:#e4e1da;background:#0f1012;border:1px solid #3a3f46;border-radius:4px}
  input:focus{outline:none;border-color:#d98a2b}
  button{padding:10px;font:inherit;font-weight:600;color:#0f1012;background:#d98a2b;border:0;border-radius:4px;cursor:pointer}
  .err{color:#c4553f}
</style></head>
<body><form method="post" action="${prefix ?? STUDIO_BASE.slice(0, -1)}/studio-login">
  <h1>Shelter Studio</h1><p>Private. Enter the studio key.</p>${message}
  <input type="password" name="key" autocomplete="current-password" autofocus required aria-label="Studio key">
  <button type="submit">Enter</button>
</form></body></html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', ...PRIVATE },
  });
}
