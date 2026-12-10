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
    'sky-day',
    'Sky · day',
    'Only the daytime sky, behind everything (it may fill the whole picture: the layers above cover it).',
  ),
  layer('sky-dusk', 'Sky · dusk', 'The sky at dawn and dusk.', true),
  layer('sky-night', 'Sky · night', 'The night sky (a moon is welcome).'),
  layer(
    'base',
    'Shelter · empty',
    'The earth in cross-section and the shelter that is always there: walls, floor, ceiling, the hatch and its ladder, wiring, the empty shelving, table, chair, bed, bedside box and the tools on the floor. Without any equipment or supplies, and without light glows: lit evenly. The code darkens it at night and when the power is off.',
  ),
  layer(
    'solar-panels',
    'Solar panels',
    'The panels on the surface and their cable down into the shelter.',
  ),
  layer(
    'rain-collector',
    'Rain collector',
    'The funnel on the surface, its pipe down through the ceiling and the filters on the wall.',
  ),
  layer(
    'ventilation',
    'Ventilation',
    'The air intake on the surface (cap and pipe) and the fan box in the ceiling. The code turns the fan when it runs.',
  ),
  layer(
    'battery',
    'Battery storage',
    'The battery bank and the charge controller with its little display.',
  ),
  layer(
    'generator',
    'Backup generator',
    'The generator (the big tank in the reference). The code adds exhaust and a shake when it runs.',
  ),
  layer('radio', 'Radio', 'The radio on the table. The code lights its dial when it is on.'),
  layer(
    'medical',
    'Medical supplies',
    'A first-aid case (not in the reference): somewhere free, on the bedside box or a wall.',
  ),
  layer('water-1', 'Water · 1st barrel', 'One blue barrel: shown while there is some water.'),
  layer(
    'water-2',
    'Water · 2nd barrel',
    'The second barrel: shown with a third of the water or more.',
  ),
  layer('water-3', 'Water · 3rd barrel', 'The third barrel: shown with two thirds or more.'),
  layer(
    'food-1',
    'Food · bottom shelf',
    'The boxes on the bottom shelf: shown while there is some food.',
  ),
  layer(
    'food-2',
    'Food · middle shelf',
    'The boxes on the middle shelf: a third of the food or more.',
  ),
  layer('food-3', 'Food · top shelf', 'The boxes on the top shelf and on top: two thirds or more.'),
  layer(
    'lights',
    'Ceiling lights on',
    'Only the light of the two ceiling tubes: the bright tubes and the light they throw on the walls and floor, transparent elsewhere. Shown while there is power and the survivor is up.',
  ),
  layer(
    'lantern',
    'Lantern',
    'The crank lantern by the ladder, unlit. It is found on a trip outside, so it is not there at the start.',
  ),
  layer(
    'lantern-glow',
    'Lantern · lit',
    'Only the warm glow of the lit lantern (the lit glass and the light around it). The code flickers it.',
  ),
  layer(
    'cracks-1',
    'Damage · light',
    'A few cracks in the walls and ceiling: shown when the structure is below 70%.',
  ),
  layer(
    'cracks-2',
    'Damage · heavy',
    'More and wider cracks, fallen bits of concrete: shown below 40%, on top of the light ones.',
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
  layer(
    'reference',
    'The whole picture',
    'Optional: everything together, as in the reference, to check the layers against.',
    true,
  ),
];

export const INBOX_REQUESTS: InboxRequest[] = [
  {
    id: 'woman-walk',
    title: 'Woman · walking',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman walking in place, seen from the side and facing left like the man, whole body in frame, transparent background (WebM with alpha). Two steps or more that loop; the camera does not move. Her standing frame is taken from it.',
  },
  {
    id: 'woman-sleep',
    title: 'Woman · asleep',
    group: SURVIVOR,
    kind: 'picture or video',
    details:
      'The woman lying asleep on her side, head to the left, whole body, transparent background (PNG, WebP or a short WebM).',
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
