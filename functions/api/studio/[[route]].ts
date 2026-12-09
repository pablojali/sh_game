/**
 * Cloudflare Pages Function for the private studio site: `GET /api/studio/info` and
 * `POST /api/studio/save`, which commits an edited data file to GitHub.
 *
 * Both sites deploy this repository, so this function exists on the public game too. It answers
 * 404 there: it only runs where the studio project's secrets are set, and only for requests that
 * carry a valid Cloudflare Access token for that Access application (checked here as well as at
 * the edge, so a misconfigured policy fails closed).
 *
 * Environment (studio Pages project only):
 *   GITHUB_TOKEN        fine-grained token, Contents: read and write, this repository only (secret)
 *   GITHUB_REPO         owner/name, e.g. pablojali/sh_game
 *   GITHUB_BRANCH       branch to commit to, e.g. main
 *   ACCESS_TEAM_DOMAIN  your Zero Trust team domain, e.g. myteam.cloudflareaccess.com
 *   ACCESS_AUD          the Access application's Audience (AUD) tag
 */

interface Env {
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
}

interface Context {
  request: Request;
  env: Env;
  params: { route?: string | string[] };
}

const DATA_PATH = /^[a-z0-9-]+\/[a-z0-9-]+\.json$/;
const MAX_BYTES = 2_000_000;

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function onRequest({ request, env, params }: Context): Promise<Response> {
  const { GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH, ACCESS_TEAM_DOMAIN, ACCESS_AUD } = env;
  if (!GITHUB_TOKEN || !GITHUB_REPO || !GITHUB_BRANCH || !ACCESS_TEAM_DOMAIN || !ACCESS_AUD)
    return json(404, { error: 'Not found' });

  const user = await verifyAccess(request, ACCESS_TEAM_DOMAIN, ACCESS_AUD);
  if (!user) return json(403, { error: 'Sign in through Cloudflare Access first.' });

  const route = [params.route ?? []].flat().join('/');
  if (route === 'info' && request.method === 'GET')
    return json(200, { target: 'github', repo: GITHUB_REPO, branch: GITHUB_BRANCH, user });

  if (route !== 'save' || request.method !== 'POST') return json(404, { error: 'Not found' });

  let path: unknown;
  let text: unknown;
  try {
    ({ path, text } = (await request.json()) as { path?: unknown; text?: unknown });
  } catch {
    return json(400, { error: 'Bad request' });
  }
  if (typeof path !== 'string' || !DATA_PATH.test(path))
    return json(400, { error: 'Not a data file path' });
  if (typeof text !== 'string' || text.length > MAX_BYTES)
    return json(400, { error: 'No file text, or too large' });
  try {
    JSON.parse(text);
  } catch {
    return json(400, { error: 'The file is not valid JSON' });
  }

  const file = `src/data/${path}`;
  const api = `https://api.github.com/repos/${GITHUB_REPO}/contents/${file}`;
  const headers = {
    authorization: `Bearer ${GITHUB_TOKEN}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'shelter-studio',
  };
  // Only existing data files can be written; their current sha is needed to update them.
  const current = await fetch(`${api}?ref=${encodeURIComponent(GITHUB_BRANCH)}`, { headers });
  if (!current.ok) return json(502, { error: `GitHub: ${file} not found (${current.status})` });
  const { sha } = (await current.json()) as { sha: string };

  const put = await fetch(api, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: `Studio: update ${file}\n\nEdited in the content studio.`,
      content: toBase64(text),
      sha,
      branch: GITHUB_BRANCH,
    }),
  });
  if (!put.ok) {
    const detail = ((await put.json().catch(() => ({}))) as { message?: string }).message;
    return json(502, {
      error: `GitHub refused the commit (${put.status}${detail ? `: ${detail}` : ''})`,
    });
  }
  const { commit } = (await put.json()) as { commit: { sha: string } };
  return json(200, {
    ok: true,
    message: `Committed ${file} to ${GITHUB_BRANCH} (${commit.sha.slice(0, 7)}). Both sites redeploy in a minute or two.`,
  });
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/* ---------------------------------------------------------------- Access */

interface Jwk extends JsonWebKey {
  kid?: string;
}

let certs: { at: number; keys: Jwk[] } | null = null;

async function accessKeys(team: string, fresh = false): Promise<Jwk[]> {
  if (!fresh && certs && Date.now() - certs.at < 3_600_000) return certs.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) return [];
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certs = { at: Date.now(), keys };
  return keys;
}

function b64url(part: string): Uint8Array<ArrayBuffer> {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The signed-in email when the request carries a valid Access token for this app, else null. */
async function verifyAccess(request: Request, team: string, aud: string): Promise<string | null> {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return null;
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64url(h))) as {
      kid?: string;
      alg?: string;
    };
    const claims = JSON.parse(new TextDecoder().decode(b64url(p))) as {
      aud?: string | string[];
      exp?: number;
      iss?: string;
      email?: string;
    };
    if (header.alg !== 'RS256') return null;
    let jwk = (await accessKeys(team)).find((k) => k.kid === header.kid);
    jwk ??= (await accessKeys(team, true)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64url(s),
      new TextEncoder().encode(`${h}.${p}`),
    );
    const auds = [claims.aud ?? []].flat();
    if (!valid || !auds.includes(aud)) return null;
    if (!claims.exp || claims.exp * 1000 < Date.now()) return null;
    if (claims.iss !== `https://${team}`) return null;
    return claims.email ?? 'signed in';
  } catch {
    return null;
  }
}
