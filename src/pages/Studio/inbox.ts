/**
 * Files Claude asked for, to upload in the studio's Uploads zone. They go to `inbox/` in the
 * repository as they are; Claude turns them into game assets and then takes them off this list.
 */

export interface InboxRequest {
  /** File name in the inbox, without extension. */
  id: string;
  title: string;
  kind: 'picture' | 'video' | 'picture or video';
  /** What to upload, in plain words. */
  details: string;
  optional?: boolean;
}

export const INBOX_REQUESTS: InboxRequest[] = [
  {
    id: 'avatar-man',
    title: 'Man · portrait',
    kind: 'picture',
    details:
      'The man standing, whole body, on a transparent background (PNG or WebP). Used for his face in the survivor choice.',
  },
  {
    id: 'avatar-woman',
    title: 'Woman · portrait',
    kind: 'picture',
    details:
      'The woman standing, whole body, on a transparent background (PNG or WebP). Used for her face in the survivor choice.',
  },
  {
    id: 'woman-walk',
    title: 'Woman · walking',
    kind: 'video',
    details:
      'The woman walking in place, seen from the side, whole body in frame, transparent background (WebM with alpha). One or two seconds that loop; the camera does not move. Her standing frame is taken from it.',
  },
  {
    id: 'woman-sleep',
    title: 'Woman · asleep',
    kind: 'picture or video',
    details:
      'The woman lying asleep on her side, whole body, transparent background (PNG, WebP or a short WebM).',
  },
  {
    id: 'man-walk',
    title: 'Man · walking',
    kind: 'video',
    optional: true,
    details:
      'Only to give both the same look: the man walking, as above. The game keeps his current sprite otherwise.',
  },
  {
    id: 'man-sleep',
    title: 'Man · asleep',
    kind: 'picture or video',
    optional: true,
    details: 'Only to give both the same look: the man asleep, as above.',
  },
];

export const ACCEPT: Record<InboxRequest['kind'], string> = {
  picture: 'image/png,image/webp,image/jpeg,image/gif',
  video: 'video/webm,video/mp4,video/quicktime',
  'picture or video':
    'image/png,image/webp,image/jpeg,image/gif,video/webm,video/mp4,video/quicktime',
};

export interface InboxFile {
  name: string;
  size: number;
}

export async function listInbox(): Promise<InboxFile[]> {
  const res = await fetch('/api/studio/inbox');
  const body = (await res.json().catch(() => ({}))) as { files?: InboxFile[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body.files ?? [];
}

export async function uploadToInbox(name: string, file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const res = await fetch('/api/studio/inbox', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, base64: btoa(bin) }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body.message ?? 'Uploaded.';
}

/** The inbox file uploaded for this name, if any. */
export const fileFor = (files: InboxFile[], id: string) =>
  files.find((f) => f.name.slice(0, f.name.lastIndexOf('.')) === id);

export const sizeLabel = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${String(Math.round(bytes / 1000))} KB`;
