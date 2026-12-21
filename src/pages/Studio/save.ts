import { studioApi } from './api';
/**
 * Where "save" goes: the project files on the dev server, or a commit on GitHub from the private
 * studio site (a Cloudflare Pages Function behind the studio key). Without either, the Studio
 * can only download files.
 */

export type SaveTarget =
  | { target: 'disk' }
  | { target: 'github'; repo: string; branch: string; problem?: string }
  | { target: 'none' };

export async function saveTarget(): Promise<SaveTarget> {
  try {
    const res = await fetch(studioApi('info'));
    if (!res.ok) return { target: 'none' };
    const info = (await res.json()) as SaveTarget;
    return info.target === 'disk' || info.target === 'github' ? info : { target: 'none' };
  } catch {
    return { target: 'none' };
  }
}

/** The file text as the repository keeps it: Prettier's JSON formatting, like `npm run format`. */
export async function formatJson(data: unknown): Promise<string> {
  const [prettier, babel, estree] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
  ]);
  return prettier.format(JSON.stringify(data, null, 2), {
    parser: 'json',
    plugins: [babel, estree],
    printWidth: 100,
    tabWidth: 2,
    endOfLine: 'lf',
  });
}

/** Saves every file together: one commit on GitHub (all or nothing), or written to disk. */
export async function saveFiles(files: { path: string; data: unknown }[]): Promise<string> {
  const body = {
    files: await Promise.all(
      files.map(async ({ path, data }) => ({ path, text: await formatJson(data) })),
    ),
  };
  const res = await fetch(studioApi('save'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const reply = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new Error(reply.error ?? res.statusText);
  return reply.message ?? 'Saved.';
}

/**
 * Adds or replaces a file of the media library: a WebP picture (src/assets/<dir>/<name>.webp) or
 * an MP4 / WebM video (src/assets/videos). The server checks the kind from the bytes.
 */
export async function uploadMedia(dir: string, name: string, blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const res = await fetch(studioApi('upload'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ dir, name, base64: btoa(bin) }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body.message ?? 'Uploaded.';
}
