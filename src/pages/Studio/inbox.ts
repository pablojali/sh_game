/**
 * Files Claude asked for, to upload in the studio's Uploads zone. They go to `inbox/` in the
 * repository as they are; Claude turns them into game assets and then takes them off this list.
 */

import manListening from '@/assets/radio/man-listening.mp4';
import womanListening from '@/assets/radio/woman-listening.mp4';
import manWriting from '@/assets/journal/man-writing.mp4';
import womanWriting from '@/assets/journal/woman-writing.mp4';
import shelterBase from '@/assets/shelter/base.webp';
import shelterBattery from '@/assets/shelter/battery.webp';
import shelterHatchOpen from '@/assets/shelter/hatch-open.webp';
import shelterLantern from '@/assets/shelter/lantern.webp';
import shelterLanternOff from '@/assets/shelter/lantern-off.webp';
import shelterLit from '@/assets/shelter/lit.webp';
import shelterMedical from '@/assets/shelter/medical.webp';
import shelterRadio from '@/assets/shelter/radio.webp';
import shelterRainCollector from '@/assets/shelter/rain-collector.webp';
import shelterSkyDay from '@/assets/shelter/sky-day.webp';
import shelterSolarPanels from '@/assets/shelter/solar-panels.webp';
import shelterVentilation from '@/assets/shelter/ventilation.webp';
import shelterWater0 from '@/assets/shelter/water-0.webp';
import shelterWater1 from '@/assets/shelter/water-1.webp';
import shelterWater2 from '@/assets/shelter/water-2.webp';
import shelterWater3 from '@/assets/shelter/water-3.webp';
import helicopter from '@/assets/surface/helicopter.webp';
import manRepair from '@/assets/survivor/repair-male.webp';
import womanRepair from '@/assets/survivor/repair-female.webp';
import womanSit from '@/assets/survivor/sit-female.webp';
import manSit from '@/assets/survivor/sit-male.webp';
import manSleep from '@/assets/survivor/sleep.webp';
import womanSleep from '@/assets/survivor/sleep-female.webp';
import womanStand from '@/assets/survivor/stand-female.webp';
import manStand from '@/assets/survivor/stand.webp';
import womanFull from '@/assets/survivors/female-full.webp';
import manFull from '@/assets/survivors/male-full.webp';
import { studioApi } from './api';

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
  /** What the game shows for it now (a picture), to compare before replacing it. */
  current?: string;
  /** `current` is a sprite strip of this many frames side by side: the first one is shown. */
  currentFrames?: number;
  /** Heading the request is listed under. */
  group: string;
  /** A layer of a picture: exactly this size, transparent around its part. */
  canvas?: { w: number; h: number };
}

/**
 * The shelter picture, in layers. Every layer is the whole picture's size, in high definition
 * (16:9); the game draws them in its own 1376-wide view, so they stay sharp on large screens.
 */
export const SHELTER_CANVAS = { w: 2720, h: 1530 };

const SURVIVOR = 'Survivor';
const SHELTER = 'Shelter layers';

/** A shelter layer request (a transparent PNG the size of the whole picture). */
function layer(
  id: string,
  title: string,
  details: string,
  optional = false,
  current?: string,
  kind: InboxRequest['kind'] = 'picture',
): InboxRequest {
  return {
    id: `shelter-${id}`,
    title,
    kind,
    group: SHELTER,
    canvas: SHELTER_CANVAS,
    details,
    ...(optional || current ? { optional: true } : {}),
    ...(current ? { inGame: true, current } : {}),
  };
}

/** A layer that is in the game already: an upload replaces it. */
const inGameLayer = (id: string, title: string, details: string, current: string) =>
  layer(id, title, details, true, current);

/**
 * Back to front: the order they are stacked in, in the studio preview and in the game. The code
 * shows each one when it applies (installed, stocked, lit, night…) and animates it.
 */
export const SHELTER_LAYERS: InboxRequest[] = [
  inGameLayer(
    'sky-day',
    'Sky',
    'The sky over the ground. The game darkens it at night and warms it at dusk.',
    shelterSkyDay,
  ),
  inGameLayer(
    'base',
    'Shelter · lights off',
    'The whole shelter and the ground, as seen with the lights off. Without the kit that has a layer of its own (radio, barrels, battery…), or it shows before it is installed.',
    shelterBase,
  ),
  inGameLayer(
    'lights',
    'Shelter · lights on',
    'The same picture with the ceiling lights on: shown while the survivor is up and there is power.',
    shelterLit,
  ),
  inGameLayer(
    'water-2',
    'Water · two barrels full',
    'Two blue barrels and a grey one: shown with between a third and two thirds of the water.',
    shelterWater2,
  ),
  inGameLayer('battery', 'Battery bank', 'Shown once the battery is installed.', shelterBattery),
  inGameLayer('radio', 'Radio', 'Shown once the radio is installed.', shelterRadio),
  inGameLayer('medical', 'Medical kit', 'Shown with medical supplies in stock.', shelterMedical),
  inGameLayer(
    'rain-collector',
    'Rain collector',
    'The funnel, pipes, filters and pump (not the barrels): shown once it is installed.',
    shelterRainCollector,
  ),
  inGameLayer(
    'solar-panels',
    'Solar panels',
    'On the surface: shown once they are installed.',
    shelterSolarPanels,
  ),
  inGameLayer(
    'ventilation',
    'Ventilation',
    'The air stack: shown once it is installed.',
    shelterVentilation,
  ),
  inGameLayer(
    'hatch-open',
    'Hatch · open',
    'The hatch open: when the survivor goes out or comes back.',
    shelterHatchOpen,
  ),
  inGameLayer(
    'lantern',
    'Lantern · lit',
    'The whole room lit only by the crank lantern hanging from the ceiling: the game cuts the lit lantern out of it.',
    shelterLantern,
  ),
  inGameLayer(
    'lantern-off',
    'Lantern · off',
    'The crank lantern alone, unlit, hanging in its place: shown once found, when it is not lit.',
    shelterLanternOff,
  ),
  inGameLayer(
    'water-1',
    'Water · one barrel full',
    'One blue barrel and two grey: shown with a third of the water or less.',
    shelterWater1,
  ),
  inGameLayer(
    'water-0',
    'Water · barrels empty',
    'All three barrels grey: shown when the drinking water has run out.',
    shelterWater0,
  ),
  inGameLayer(
    'water-3',
    'Water · three barrels full',
    'All three barrels blue. Shown with two thirds of the water or more (with less, the two-barrel picture).',
    shelterWater3,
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
];

export const INBOX_REQUESTS: InboxRequest[] = [
  {
    id: 'man-sleep',
    current: manSleep,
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
    current: womanSleep,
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
    current: manStand,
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
    current: manFull,
    title: 'Man · standing',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The man standing, whole body, transparent background (PNG or WebP). Shown whole in the survivor choice.',
  },
  {
    id: 'avatar-woman',
    current: womanFull,
    title: 'Woman · standing',
    group: SURVIVOR,
    kind: 'picture',
    inGame: true,
    optional: true,
    details:
      'The woman standing, whole body, transparent background (PNG or WebP). Shown whole in the survivor choice.',
  },
  {
    id: 'woman-walk',
    current: womanStand,
    inGame: true,
    optional: true,
    title: 'Woman · walking',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman walking in place, seen from the side and facing left like the man, whole body in frame, transparent background (WebM with alpha). Two steps or more that loop; the camera does not move. Her standing frame is taken from it.',
  },
  {
    id: 'woman-sit',
    current: womanSit,
    currentFrames: 16,
    inGame: true,
    optional: true,
    title: 'Woman · sitting, eating',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman sitting on a chair like the man, seen from the side and facing left, eating or with her hands busy. Whole body and the chair in frame, transparent background (WebM with alpha), the camera does not move. Shown at mealtimes; it is played forth and back.',
  },
  {
    id: 'man-sit',
    current: manSit,
    currentFrames: 16,
    inGame: true,
    optional: true,
    title: 'Man · sitting, eating',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The man sitting on a chair, seen from the side and facing left, eating or with his hands busy. Whole body and the chair in frame, transparent background (WebM with alpha), the camera does not move. Shown at mealtimes; it is played forth and back.',
  },
  {
    id: 'woman-repair',
    current: womanRepair,
    currentFrames: 20,
    inGame: true,
    optional: true,
    title: 'Woman · kneeling, repairing',
    group: SURVIVOR,
    kind: 'video',
    details:
      'The woman kneeling, seen from the side and facing left, working with a tool on something low in front of her. Whole body in frame, transparent background (WebM with alpha), the camera does not move, a few seconds that loop. Shown during maintenance hours.',
  },
  {
    id: 'man-repair',
    current: manRepair,
    currentFrames: 20,
    inGame: true,
    optional: true,
    title: 'Man · kneeling, repairing',
    group: SURVIVOR,
    kind: 'video',
    details: 'The man, the same as the woman above.',
  },
  {
    id: 'woman-journal',
    current: womanWriting,
    inGame: true,
    optional: true,
    title: 'Woman · writing the journal',
    group: SURVIVOR,
    kind: 'video',
    details:
      'Vertical (9:16, e.g. 1080×1920): the woman writing in her journal, by lamplight or the shelter lights. A few seconds that loop, the camera still or barely moving, MP4 or WebM. Shown beside the journal when a new page opens.',
  },
  {
    id: 'man-journal',
    current: manWriting,
    inGame: true,
    optional: true,
    title: 'Man · writing the journal',
    group: SURVIVOR,
    kind: 'video',
    details: 'The man, the same as the woman above.',
  },
  {
    id: 'woman-radio',
    current: womanListening,
    inGame: true,
    optional: true,
    title: 'Woman · listening to the radio',
    group: SURVIVOR,
    kind: 'video',
    details:
      'Vertical (9:16, e.g. 720×1280): the woman at the table, tuning and listening to the radio. A few seconds, the camera still or barely moving, MP4 or WebM. Shown in the middle of the radio console.',
  },
  {
    id: 'man-radio',
    current: manListening,
    inGame: true,
    optional: true,
    title: 'Man · listening to the radio',
    group: SURVIVOR,
    kind: 'video',
    details: 'The man, the same as the woman above.',
  },
  ...SHELTER_LAYERS,
  {
    id: 'helicopter',
    current: helicopter,
    currentFrames: 12,
    inGame: true,
    title: 'Rescue helicopter',
    group: 'On the surface',
    kind: 'video',
    optional: true,
    details:
      'The rescue helicopter seen from the side, rotors turning, transparent background (WebM with alpha), any size (720×1280 is fine). The camera does not move; a few seconds that loop. Claude places it on the surface by the hatch when you are evacuated.',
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
  /** Git blob id on the studio site (changes with the content). */
  sha?: string;
}

/** Where the studio reads an uploaded file (the inbox is not served by the site). */
export const rawUrl = (file: InboxFile) =>
  studioApi(`inbox/raw?name=${encodeURIComponent(file.name)}&v=${file.sha ?? String(file.size)}`);

export async function listInbox(): Promise<InboxFile[]> {
  const res = await fetch(studioApi('inbox'));
  const body = (await res.json().catch(() => ({}))) as { files?: InboxFile[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body.files ?? [];
}

async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Saves the files to the inbox together, in one commit on the studio site. */
export async function saveToInbox(files: { name: string; file: Blob }[]): Promise<string> {
  const payload = {
    files: await Promise.all(
      files.map(async ({ name, file }) => ({ name, base64: await base64Of(file) })),
    ),
  };
  const res = await fetch(studioApi('inbox'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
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
