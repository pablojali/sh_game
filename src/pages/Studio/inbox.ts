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
  /** Already in the game: an upload replaces it. */
  inGame?: boolean;
  /** Heading the request is listed under. */
  group: string;
  /** A layer of a picture: exactly this size, transparent around its part. */
  canvas?: { w: number; h: number };
}

/** The new shelter picture, in layers. Every layer is the whole picture's size. */
export const SHELTER_CANVAS = { w: 1376, h: 768 };

const SURVIVOR = 'Survivor';
const SHELTER = 'Shelter layers';

/** A shelter layer request (a transparent PNG the size of the whole picture). */
function layer(id: string, title: string, details: string, optional = false): InboxRequest {
  return {
    id: `shelter-${id}`,
    title,
    kind: 'picture',
    group: SHELTER,
    canvas: SHELTER_CANVAS,
    details,
    ...(optional ? { optional } : {}),
  };
}

/**
 * Back to front: the order they are stacked in, in the studio preview and in the game. The code
 * shows each one when it applies (installed, stocked, lit, night…) and animates it.
 */
export const SHELTER_LAYERS: InboxRequest[] = [
  layer(
    'water-1',
    'Water · one barrel full',
    'Like the barrels you sent (two blue, one grey): one blue and two grey. Shown with a third of the water or less.',
  ),
  layer(
    'water-3',
    'Water · three barrels full',
    'All three barrels blue. Shown with two thirds of the water or more (with less, the two-barrel picture).',
  ),
  layer(
    'generator',
    'Backup generator',
    'The generator, somewhere on the floor (the corner by the closet or under the stairs). Without it, the game shows only its exhaust on the stack when it runs.',
    true,
  ),
  layer(
    'sky-dusk',
    'Sky · dusk',
    'The sky at dawn and dusk. Without it, day and night are blended.',
    true,
  ),
  layer(
    'cracks-1',
    'Damage · light',
    'A few cracks in the walls and ceiling: shown when the structure is below 70%. Without it, the game draws thin cracks.',
    true,
  ),
  layer(
    'cracks-2',
    'Damage · heavy',
    'More and wider cracks, fallen bits of concrete: shown below 40%, on top of the light ones.',
    true,
  ),
  layer(
    'army',
    'Army at the hatch',
    'An army truck and soldiers on the surface, by the hatch: the last day.',
    true,
  ),
  layer(
    'helicopter',
    'Rescue helicopter',
    'A rescue helicopter landed on the surface, by the hatch: when you are evacuated.',
    true,
  ),
];

export const INBOX_REQUESTS: InboxRequest[] = [
  {
    id: 'man-sleep',
    title: 'Man · asleep',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The man lying asleep on his side, head to the left, whole body, transparent background (PNG or WebP).',
  },
  {
    id: 'woman-sleep',
    title: 'Woman · asleep',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The woman lying asleep on her side, head to the left, whole body, transparent background (PNG or WebP). Lying in any direction is fine: she is turned to fit the bunk.',
  },
  {
    id: 'man-walk',
    title: 'Man · walking',
    group: SURVIVOR,
    kind: 'video',
    inGame: true,
    optional: true,
    details:
      'The man walking in place, seen from the side and facing left, whole body in frame, transparent background (WebM with alpha), the camera does not move, two steps or more that loop. His standing frame is taken from it.',
  },
  {
    id: 'avatar-man',
    title: 'Man · portrait',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The man standing, whole body, transparent background (PNG or WebP). His face is used in the survivor choice.',
  },
  {
    id: 'avatar-woman',
    title: 'Woman · portrait',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The woman standing, whole body, transparent background (PNG or WebP). Her face is used in the survivor choice.',
  },
  {
    id: 'woman-walk',
    title: 'Woman · walking',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman walking in place, seen from the side and facing left like the man, whole body in frame, transparent background (WebM with alpha). Two steps or more that loop; the camera does not move. Her standing frame is taken from it.',
  },
  {
    id: 'woman-sit',
    title: 'Woman · sitting, eating',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman sitting on a low stool, seen from the side and facing left, eating from a can or bowl. Whole body and the stool in frame, transparent background (WebM with alpha), the camera does not move, a few seconds that loop. Shown at mealtimes.',
  },
  {
    id: 'man-sit',
    title: 'Man · sitting, eating',
    group: SURVIVOR,
    kind: 'video',
    details: 'The man, the same as the woman above.',
  },
  {
    id: 'woman-repair',
    title: 'Woman · kneeling, repairing',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman kneeling, seen from the side and facing left, working with a tool on something low in front of her. Whole body in frame, transparent background (WebM with alpha), the camera does not move, a few seconds that loop. Shown during maintenance hours.',
  },
  {
    id: 'man-repair',
    title: 'Man · kneeling, repairing',
    group: SURVIVOR,
    kind: 'video',
    details: 'The man, the same as the woman above.',
  },
  ...SHELTER_LAYERS,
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
  /** Git blob id on the studio site (changes with the content). */
  sha?: string;
}

/** Where the studio reads an uploaded file (the inbox is not served by the site). */
export const rawUrl = (file: InboxFile) =>
  `/api/studio/inbox/raw?name=${encodeURIComponent(file.name)}&v=${file.sha ?? String(file.size)}`;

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
