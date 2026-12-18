import {
  excludePlayer,
  readAnalytics,
  readMarketing,
  type AnalyticsEnv,
} from '../../../studio-server/analytics';
import { signedIn } from '../../../studio-server/auth';
import { checkUpload } from '../../../studio-server/media';
import {
  INBOX_DIR,
  INBOX_FILE,
  INBOX_TYPES,
  PROMO_DIR,
  PROMO_FILE,
  readInboxUploads,
  sameName,
} from '../../../studio-server/inbox';

/**
 * Cloudflare Pages Function for the private studio site: `GET /api/studio/info`,
 * `POST /api/studio/save`, which commits the edited data files to GitHub, all in one commit,
 * `POST /api/studio/upload` (a picture or video for the game) and `GET`/`POST /api/studio/inbox` (files
 * uploaded for Claude, see studio-server/inbox.ts).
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
 *   SUPABASE_URL, SUPABASE_SECRET_KEY  for `GET /api/studio/analytics`,
 *                  `POST /api/studio/analytics/exclude` and `GET /api/studio/marketing` (see
 *                  studio-server/analytics.ts; the key is a secret)
 */

interface Env extends AnalyticsEnv {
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

/** `folder/file.json`, or one level deeper (`i18n/earthquake/es.json`): never outside src/data. */
const DATA_PATH = /^[a-z0-9-]+(\/[a-z0-9-]+)?\/[a-z0-9-]+\.json$/;
const MAX_BYTES = 2_000_000;

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function onRequest({ request, env, params }: Context): Promise<Response> {
  const key = env.STUDIO_KEY;
  // Values pasted into the dashboard often carry stray spaces, quotes or a full URL.
  const token = clean(env.GITHUB_TOKEN);
  const repo = clean(env.GITHUB_REPO)
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  const branch = clean(env.GITHUB_BRANCH);
  if (!key || !token || !repo || !branch) return json(404, { error: 'Not found' });
  if (!(await signedIn(request, key))) return json(401, { error: 'Sign in first.' });
  const gh = github(token);

  const route = [params.route ?? []].flat().join('/');
  if (route === 'info' && request.method === 'GET') {
    // Check the token against the repository now, so a setup problem shows before any edit.
    const res = await gh(`https://api.github.com/repos/${repo}`);
    const body = (await res.json().catch(() => ({}))) as {
      message?: string;
      permissions?: { push?: boolean };
    };
    const problem = !res.ok
      ? `GitHub answered ${String(res.status)} for ${repo}${body.message ? `: ${body.message}` : ''}`
      : body.permissions && !body.permissions.push
        ? `The token cannot write to ${repo} (needs Contents: Read and write)`
        : undefined;
    return json(200, { target: 'github', repo, branch, ...(problem ? { problem } : {}) });
  }

  if (route === 'analytics' && request.method === 'GET') {
    const { status, body } = await readAnalytics(env);
    return json(status, body);
  }
  if (route === 'marketing' && request.method === 'GET') {
    const { status, body } = await readMarketing(env);
    return json(status, body);
  }
  if (route === 'analytics/exclude' && request.method === 'POST') {
    const input: unknown = await request.json().catch(() => null);
    const { status, body } = await excludePlayer(env, input);
    return json(status, body);
  }
  if (route === 'upload' && request.method === 'POST') return upload(request, gh, repo, branch);
  if (route === 'inbox' && request.method === 'GET') {
    const files = await inboxFiles(gh, repo, branch);
    return 'error' in files ? json(502, files) : json(200, { files });
  }
  if (route === 'inbox' && request.method === 'POST') return toInbox(request, gh, repo, branch);
  if (route === 'promo' && request.method === 'GET') {
    const files = await inboxFiles(gh, repo, branch, PROMO_DIR);
    return 'error' in files ? json(502, files) : json(200, { files });
  }
  if ((route === 'inbox/raw' || route === 'promo/raw') && request.method === 'GET') {
    // One file, for the studio's previews and downloads (neither folder is served by the site).
    const promo = route === 'promo/raw';
    const params = new URL(request.url).searchParams;
    const name = params.get('name') ?? '';
    if (!(promo ? PROMO_FILE : INBOX_FILE).test(name))
      return json(400, { error: 'Not a file there' });
    const res = await gh(
      `https://api.github.com/repos/${repo}/contents/${promo ? PROMO_DIR : INBOX_DIR}/${name}?ref=${encodeURIComponent(branch)}`,
      { accept: 'application/vnd.github.raw' },
    );
    if (!res.ok) return json(res.status === 404 ? 404 : 502, { error: await describe(res) });
    return new Response(res.body, {
      headers: {
        'content-type': INBOX_TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream',
        'cache-control': 'private, no-store',
        ...(params.has('download')
          ? { 'content-disposition': `attachment; filename="${name}"` }
          : {}),
      },
    });
  }
  if (route !== 'save' || request.method !== 'POST') return json(404, { error: 'Not found' });

  let files: { path: string; text: string }[];
  try {
    files = readFiles(await request.json());
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : 'Bad request' });
  }
  return commitFiles(gh, repo, branch, files);
}

const MAX_FILES = 50;

/**
 * The files to save: `{ files: [{ path, text }] }`, or one `{ path, text }`. Every one must be
 * an existing-style JSON data path with valid JSON, or nothing is saved.
 */
export function readFiles(body: unknown): { path: string; text: string }[] {
  const b = (body ?? {}) as { files?: unknown; path?: unknown; text?: unknown };
  const list = Array.isArray(b.files) ? (b.files as unknown[]) : [b];
  if (list.length === 0 || list.length > MAX_FILES) throw new Error('No files, or too many');
  const seen = new Set<string>();
  return list.map((f) => {
    const { path, text } = (f ?? {}) as { path?: unknown; text?: unknown };
    if (typeof path !== 'string' || !DATA_PATH.test(path)) throw new Error('Not a data file path');
    if (seen.has(path)) throw new Error(`${path} is listed twice`);
    seen.add(path);
    if (typeof text !== 'string' || text.length > MAX_BYTES)
      throw new Error('No file text, or too large');
    try {
      JSON.parse(text);
    } catch {
      throw new Error(`${path} is not valid JSON`);
    }
    return { path, text };
  });
}

/**
 * Commits every file in one commit on the branch (all or nothing), through the Git Data API:
 * blobs in a new tree on top of the branch's tree, a commit, then a fast-forward of the branch.
 * If the branch moved meanwhile, it starts again on top of it.
 */
async function commitFiles(
  gh: ReturnType<typeof github>,
  repo: string,
  branch: string,
  files: { path: string; text: string }[],
): Promise<Response> {
  const api = `https://api.github.com/repos/${repo}`;
  const paths = files.map((f) => `src/data/${f.path}`);
  // Only existing data files can be written.
  for (const file of paths) {
    const res = await gh(`${api}/contents/${file}?ref=${encodeURIComponent(branch)}`);
    if (!res.ok) return json(502, { error: `GitHub, reading ${file}: ${await describe(res)}` });
  }
  const message =
    paths.length === 1
      ? `Studio: update ${paths[0]}\n\nEdited in the content studio.`
      : `Studio: update ${String(paths.length)} data files\n\nEdited in the content studio:\n${paths.map((p) => `- ${p}`).join('\n')}`;

  const what = paths.length === 1 ? (paths[0] ?? '') : `${String(paths.length)} files`;
  return commitEntries(
    gh,
    api,
    branch,
    files.map((f, i) => ({ path: paths[i] ?? '', mode: '100644', type: 'blob', content: f.text })),
    message,
    what,
    ' Both sites redeploy in a minute or two.',
  );
}

type TreeEntry = { path: string; mode: '100644'; type: 'blob' } & (
  { content: string } | { sha: string | null }
);

/**
 * One commit on the branch with these tree entries on top of its tree (a null sha deletes the
 * path), then a fast-forward of the branch. If the branch moved meanwhile, it starts again on
 * top of it.
 */
async function commitEntries(
  gh: ReturnType<typeof github>,
  api: string,
  branch: string,
  entries: TreeEntry[],
  message: string,
  what: string,
  after = '',
): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(`${api}/git/ref/heads/${encodeURIComponent(branch)}`);
    if (!ref.ok) return json(502, { error: `GitHub, reading ${branch}: ${await describe(ref)}` });
    const head = ((await ref.json()) as { object: { sha: string } }).object.sha;
    const parent = await gh(`${api}/git/commits/${head}`);
    if (!parent.ok)
      return json(502, { error: `GitHub, reading ${branch}: ${await describe(parent)}` });
    const baseTree = ((await parent.json()) as { tree: { sha: string } }).tree.sha;

    const tree = await gh(`${api}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({ base_tree: baseTree, tree: entries }),
    });
    if (!tree.ok) return json(502, { error: `GitHub refused the files: ${await describe(tree)}` });
    const treeSha = ((await tree.json()) as { sha: string }).sha;
    if (treeSha === baseTree)
      return json(200, {
        ok: true,
        message: `Nothing to commit: ${branch} already has these files.`,
      });

    const commit = await gh(`${api}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree: treeSha, parents: [head] }),
    });
    if (!commit.ok)
      return json(502, { error: `GitHub refused the commit: ${await describe(commit)}` });
    const sha = ((await commit.json()) as { sha: string }).sha;

    const move = await gh(`${api}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha, force: false }),
    });
    if (move.ok)
      return json(200, {
        ok: true,
        message: `Committed ${what} to ${branch} (${sha.slice(0, 7)}).${after}`,
      });
    // 422: the branch moved since it was read (another commit landed): try again on top of it.
    if (move.status !== 422)
      return json(502, { error: `GitHub refused to update ${branch}: ${await describe(move)}` });
  }
  return json(502, { error: `${branch} kept changing; try again in a moment.` });
}

/** The files in the inbox (or promo) folder on the branch (none when the folder does not exist yet). */
async function inboxFiles(
  gh: ReturnType<typeof github>,
  repo: string,
  branch: string,
  dir: string = INBOX_DIR,
): Promise<{ name: string; size: number; sha: string }[] | { error: string }> {
  const res = await gh(
    `https://api.github.com/repos/${repo}/contents/${dir}?ref=${encodeURIComponent(branch)}`,
  );
  if (res.status === 404) return [];
  if (!res.ok) return { error: `GitHub, reading ${dir}: ${await describe(res)}` };
  const list = (await res.json()) as { name: string; size: number; sha: string; type: string }[];
  return list
    .filter((f) => f.type === 'file' && f.name !== 'README.md')
    .map(({ name, size, sha }) => ({ name, size, sha }));
}

/**
 * Adds files to the inbox, each replacing any earlier upload with the same name, all in one
 * commit.
 */
async function toInbox(
  request: Request,
  gh: ReturnType<typeof github>,
  repo: string,
  branch: string,
): Promise<Response> {
  let files: { name: string; base64: string; ext: string }[];
  try {
    files = readInboxUploads(await request.json());
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : 'Bad request' });
  }
  const api = `https://api.github.com/repos/${repo}`;
  const existing = await inboxFiles(gh, repo, branch);
  if ('error' in existing) return json(502, existing);
  const entries: TreeEntry[] = [];
  const paths: string[] = [];
  for (const file of files) {
    const blob = await gh(`${api}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: file.base64, encoding: 'base64' }),
    });
    if (!blob.ok)
      return json(502, { error: `GitHub refused ${file.name}: ${await describe(blob)}` });
    const sha = ((await blob.json()) as { sha: string }).sha;
    const path = `${INBOX_DIR}/${file.name}.${file.ext}`;
    paths.push(path);
    entries.push({ path, mode: '100644', type: 'blob', sha });
    for (const f of existing)
      if (sameName(f.name, file.name) && `${INBOX_DIR}/${f.name}` !== path)
        entries.push({ path: `${INBOX_DIR}/${f.name}`, mode: '100644', type: 'blob', sha: null });
  }
  const title =
    paths.length === 1
      ? `Studio: upload ${paths[0] ?? ''}`
      : `Studio: upload ${String(paths.length)} files to the inbox`;
  return commitEntries(
    gh,
    api,
    branch,
    entries,
    `${title}\n\nUploaded to the inbox in the content studio:\n${paths.map((p) => `- ${p}`).join('\n')}`,
    paths.length === 1 ? (paths[0] ?? '') : `${String(paths.length)} files`,
  );
}

/**
 * Adds or replaces a file of the media library: a WebP picture in src/assets/<intro|avatars|
 * photos>, or an MP4 / WebM video in src/assets/videos (see studio-server/media.ts). A video
 * uploaded in the other format replaces the old one.
 */
async function upload(
  request: Request,
  gh: ReturnType<typeof github>,
  repo: string,
  branch: string,
): Promise<Response> {
  let dir: unknown;
  let name: unknown;
  let base64: unknown;
  try {
    ({ dir, name, base64 } = (await request.json()) as Record<string, unknown>);
  } catch {
    return json(400, { error: 'Bad request' });
  }
  let file: string;
  try {
    file = `src/assets/${checkUpload(dir, name, base64).file}`;
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : 'Bad request' });
  }
  const at = (path: string) => `https://api.github.com/repos/${repo}/contents/${path}`;
  const ref = `?ref=${encodeURIComponent(branch)}`;
  const shaOf = async (path: string): Promise<string | undefined | Response> => {
    const res = await gh(`${at(path)}${ref}`);
    if (res.status === 404) return undefined;
    if (!res.ok) return json(502, { error: `GitHub, reading ${path}: ${await describe(res)}` });
    return ((await res.json()) as { sha: string }).sha;
  };
  const sha = await shaOf(file);
  if (sha instanceof Response) return sha;
  const put = await gh(at(file), {
    method: 'PUT',
    body: JSON.stringify({
      message: `Studio: ${sha ? 'replace' : 'add'} ${file}\n\nUploaded in the content studio.`,
      content: base64,
      branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!put.ok) return json(502, { error: `GitHub refused the file: ${await describe(put)}` });
  // The same video in the other format would shadow it: take it away.
  if (dir === 'videos')
    for (const ext of ['mp4', 'webm']) {
      const other = file.replace(/\.\w+$/, `.${ext}`);
      if (other === file) continue;
      const old = await shaOf(other);
      if (typeof old !== 'string') continue;
      await gh(at(other), {
        method: 'DELETE',
        body: JSON.stringify({
          message: `Studio: remove ${other}\n\nReplaced by ${file} in the content studio.`,
          sha: old,
          branch,
        }),
      });
    }
  return json(200, {
    ok: true,
    message: `Committed ${file}. It ships with the next deploy (a minute or two); until then it shows from this browser.`,
  });
}

function clean(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

/** GitHub API calls with the token; one retry on a server or network error. */
function github(token: string) {
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'shelter-studio (Cloudflare Pages Function)',
  };
  return async (
    url: string,
    { accept, ...init }: { method?: string; body?: string; accept?: string } = {},
  ): Promise<Response> => {
    const base = accept ? { ...headers, accept } : headers;
    const go = () =>
      fetch(url, {
        ...init,
        headers: init.body ? { ...base, 'content-type': 'application/json' } : base,
      });
    try {
      const res = await go();
      if (res.status < 500) return res;
      console.log(`GitHub ${String(res.status)} on ${url}; retrying once`);
    } catch (e) {
      console.log(`GitHub request failed on ${url}: ${String(e)}; retrying once`);
    }
    try {
      return await go();
    } catch (e) {
      return new Response(JSON.stringify({ message: `network error: ${String(e)}` }), {
        status: 599,
      });
    }
  };
}

/** Status and GitHub's own message, for the Studio to show. */
async function describe(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  let message = text.slice(0, 200);
  try {
    message = (JSON.parse(text) as { message?: string }).message ?? message;
  } catch {
    // Not JSON (an HTML error page): keep the start of it.
  }
  const hint =
    res.status === 401
      ? ' (the token is wrong or expired)'
      : res.status === 403 || res.status === 404
        ? ' (check GITHUB_REPO and that the token has this repository with Contents: Read and write)'
        : res.status >= 500
          ? ' (GitHub or the connection to it failed; try again in a minute)'
          : '';
  return `${String(res.status)}${message ? ` ${message.replace(/\s+/g, ' ').trim()}` : ''}${hint}`;
}
