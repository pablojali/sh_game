import { signedIn } from '../../../studio-server/auth';

/**
 * Cloudflare Pages Function for the private studio site: `GET /api/studio/info` and
 * `POST /api/studio/save`, which commits an edited data file to GitHub.
 *
 * Both sites deploy this repository, so this function exists on the public game too. It answers
 * 404 there: it only runs where the studio project's secrets are set, and only for a signed-in
 * session (checked here as well as in the site's middleware, so a mistake there fails closed).
 *
 * Environment (studio Pages project only):
 *   STUDIO_KEY     the key to enter the studio (secret, 24+ characters)
 *   GITHUB_TOKEN   fine-grained token, Contents: read and write, this repository only (secret)
 *   GITHUB_REPO    owner/name, e.g. pablojali/sh_game
 *   GITHUB_BRANCH  branch to commit to, e.g. main
 */

interface Env {
  STUDIO_KEY?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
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
  const { STUDIO_KEY, GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH } = env;
  if (!STUDIO_KEY || !GITHUB_TOKEN || !GITHUB_REPO || !GITHUB_BRANCH)
    return json(404, { error: 'Not found' });
  if (!(await signedIn(request, STUDIO_KEY))) return json(401, { error: 'Sign in first.' });

  const route = [params.route ?? []].flat().join('/');
  if (route === 'info' && request.method === 'GET')
    return json(200, { target: 'github', repo: GITHUB_REPO, branch: GITHUB_BRANCH });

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
