/**
 * The studio's inbox: pictures and videos uploaded for Claude to work into the game (avatars,
 * sprite videos…). They land as-is in `inbox/<name>.<ext>` at the root of the repository, outside
 * `src` and `public`, so nothing there ships with either site. Shared by the studio site's
 * function and the dev server, so both apply the same rules.
 */

export const INBOX_DIR = 'inbox';

/** Largest file taken, in bytes (the request carries it as base64, a third larger). */
export const INBOX_MAX_BYTES = 15_000_000;

const NAME = /^[a-z0-9-]{1,40}$/;

/** The kind of file, from its first bytes (the name the browser gave it is not trusted). */
export function inboxExtension(head: Uint8Array): string | undefined {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (head[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  if (ascii(4, 8) === 'ftyp') return ascii(8, 10) === 'qt' ? 'mov' : 'mp4';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'gif';
  return undefined;
}

/** Checks an upload `{ name, base64 }`; throws a message for the studio to show. */
export function readInboxUpload(body: unknown): { name: string; base64: string; ext: string } {
  const { name, base64 } = (body ?? {}) as { name?: unknown; base64?: unknown };
  if (typeof name !== 'string' || !NAME.test(name))
    throw new Error('Name: lowercase letters, digits and dashes');
  if (typeof base64 !== 'string' || base64.length === 0) throw new Error('No file');
  if ((base64.length * 3) / 4 > INBOX_MAX_BYTES + 3)
    throw new Error(`Over ${String(INBOX_MAX_BYTES / 1_000_000)} MB`);
  let head: Uint8Array;
  try {
    head = Uint8Array.from(atob(base64.slice(0, 24)), (c) => c.charCodeAt(0));
  } catch {
    throw new Error('The file is not base64');
  }
  const ext = inboxExtension(head);
  if (!ext) throw new Error('Not a picture (PNG, JPG, WebP, GIF) or video (WebM, MP4, MOV)');
  return { name, base64, ext };
}

/** The inbox files with this name and another extension: an upload replaces them. */
export const sameName = (file: string, name: string) =>
  file.slice(0, file.lastIndexOf('.')) === name;

/** A file in the inbox, as listed (name and extension), and the type it is served with. */
export const INBOX_FILE = /^[a-z0-9-]{1,40}\.(png|jpg|webp|gif|webm|mp4|mov)$/;

export const INBOX_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  webm: 'video/webm',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};
