/**
 * What the Studio may upload into the game's media library (src/assets/<dir>/<name>.<ext>):
 * WebP pictures, already cropped by the Studio, and MP4 or WebM videos, as they are. Checked the
 * same way by the dev server (vite.config.ts) and the studio site's function.
 */

/** Folders of src/assets the Studio writes to, and what each holds. */
export const UPLOAD_DIRS = {
  intro: 'picture',
  avatars: 'picture',
  photos: 'picture',
  videos: 'video',
} as const;

export type UploadDir = keyof typeof UPLOAD_DIRS;

export const MAX_PICTURE_BYTES = 1_500_000;
/** Kept well under Cloudflare's 25 MiB per static file, and light enough to load on a phone. */
export const MAX_VIDEO_BYTES = 15_000_000;

/** The base64 text of a file of `bytes` bytes. */
export const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4;

/** The kind of a file from its first bytes: webp, mp4, webm, or null. */
export function sniff(head: Uint8Array): 'webp' | 'mp4' | 'webm' | null {
  const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(4, 8) === 'ftyp') return 'mp4';
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  return null;
}

function decodeHead(base64: string): Uint8Array {
  try {
    const bin = atob(base64.slice(0, 24));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}

/**
 * Checks an upload (`{ dir, name, base64 }`) and returns where it goes, under src/assets, or
 * throws with a message for the Studio.
 */
export function checkUpload(dir: unknown, name: unknown, base64: unknown): { file: string } {
  if (typeof dir !== 'string' || !(dir in UPLOAD_DIRS)) throw new Error('Unknown media folder');
  if (typeof name !== 'string' || !/^[a-z0-9-]{1,40}$/.test(name))
    throw new Error('Name: lowercase letters, digits and dashes');
  if (typeof base64 !== 'string' || base64.length === 0) throw new Error('No file');
  const video = UPLOAD_DIRS[dir as UploadDir] === 'video';
  const max = video ? MAX_VIDEO_BYTES : MAX_PICTURE_BYTES;
  if (base64.length > base64Length(max))
    throw new Error(video ? 'Video over 15 MB' : 'Picture over 1.5 MB');
  const kind = sniff(decodeHead(base64));
  if (video ? kind !== 'mp4' && kind !== 'webm' : kind !== 'webp')
    throw new Error(video ? 'Not an MP4 or WebM video' : 'Not a WebP picture');
  return { file: `${dir}/${name}.${kind}` };
}
