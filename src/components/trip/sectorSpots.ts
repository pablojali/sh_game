import type { SectorId } from '@/types/config.types';
import commercialImage from '@/assets/map/sector-commercial.webp';
import industrialImage from '@/assets/map/sector-industrial.webp';
import medicalImage from '@/assets/map/sector-medical.webp';
import residentialImage from '@/assets/map/sector-residential.webp';

/** What a building or plot is: each has a name under `map.spot.<kind>`. */
export type SpotKind =
  | 'supermarket'
  | 'shops'
  | 'offices'
  | 'apartments'
  | 'ruins'
  | 'parking'
  | 'warehouse'
  | 'factory'
  | 'tanks'
  | 'workshop'
  | 'hospital'
  | 'wing'
  | 'clinic'
  | 'pharmacy'
  | 'garage'
  | 'house';

export const SPOT_KINDS: readonly SpotKind[] = [
  'supermarket',
  'shops',
  'offices',
  'apartments',
  'ruins',
  'parking',
  'warehouse',
  'factory',
  'tanks',
  'workshop',
  'hospital',
  'wing',
  'clinic',
  'pharmacy',
  'garage',
  'house',
];

export interface Spot {
  /** Remembered in the save once searched: never rename. */
  id: string;
  kind: SpotKind;
  /** Centre of the building on the close-up, in the picture's design pixels (`w` × `h`). */
  x: number;
  y: number;
}

export interface SectorView {
  image: string;
  /** The design size the coordinates below are given in (the original picture's). */
  w: number;
  h: number;
  /** The picture's English caption boxes, covered by translated ones: x, y, w, h. */
  title: [number, number, number, number];
  /** A caption painted over the sector itself (the medical centre's), covered too. */
  label?: [number, number, number, number];
  spots: Spot[];
}

const spot = (sector: string, name: string, kind: SpotKind, x: number, y: number): Spot => ({
  id: `${sector}-${name}`,
  kind,
  x,
  y,
});

/** The close-up of each sector: its picture and the buildings that can be picked on it. */
export const SECTOR_VIEWS: Record<SectorId, SectorView> = {
  commercial: {
    image: commercialImage,
    w: 2000,
    h: 1333,
    title: [24, 20, 636, 214],
    spots: [
      spot('commercial', 'market', 'supermarket', 990, 664),
      spot('commercial', 'arcade', 'shops', 1235, 427),
      spot('commercial', 'offices', 'offices', 965, 302),
      spot('commercial', 'block-north', 'apartments', 1060, 166),
      spot('commercial', 'block-top', 'apartments', 1220, 113),
      spot('commercial', 'shops', 'shops', 1255, 290),
      spot('commercial', 'ruin', 'ruins', 1465, 273),
      spot('commercial', 'corner', 'offices', 1545, 355),
      spot('commercial', 'parking', 'parking', 1000, 1019),
    ],
  },
  industrial: {
    image: industrialImage,
    w: 2000,
    h: 1333,
    title: [24, 18, 636, 122],
    spots: [
      spot('industrial', 'offices', 'offices', 535, 460),
      spot('industrial', 'gantry', 'ruins', 760, 330),
      spot('industrial', 'hall', 'warehouse', 570, 670),
      spot('industrial', 'plant', 'factory', 920, 540),
      spot('industrial', 'tanks', 'tanks', 930, 650),
      spot('industrial', 'chimney', 'factory', 1300, 500),
      spot('industrial', 'annex', 'workshop', 1485, 640),
      spot('industrial', 'boiler', 'ruins', 540, 920),
      spot('industrial', 'shed-west', 'warehouse', 945, 940),
      spot('industrial', 'shed-east', 'warehouse', 1220, 945),
      spot('industrial', 'hut', 'workshop', 1365, 900),
    ],
  },
  medical: {
    image: medicalImage,
    w: 2000,
    h: 1333,
    title: [24, 18, 636, 122],
    label: [834, 140, 332, 202],
    spots: [
      spot('medical', 'hospital', 'hospital', 940, 810),
      spot('medical', 'wing-west', 'wing', 660, 760),
      spot('medical', 'wing-east', 'wing', 1215, 800),
      spot('medical', 'tower', 'clinic', 965, 570),
      spot('medical', 'north', 'offices', 950, 410),
      spot('medical', 'clinic', 'clinic', 1350, 440),
      spot('medical', 'pharmacy', 'pharmacy', 610, 470),
      spot('medical', 'annex', 'offices', 1445, 810),
      spot('medical', 'garage', 'garage', 1220, 935),
      spot('medical', 'parking', 'parking', 1000, 1030),
    ],
  },
  residential: {
    image: residentialImage,
    w: 2000,
    h: 1333,
    title: [24, 18, 636, 122],
    spots: [
      spot('residential', 'h1', 'house', 955, 230),
      spot('residential', 'h2', 'house', 1045, 285),
      spot('residential', 'h3', 'house', 830, 350),
      spot('residential', 'h4', 'house', 640, 385),
      spot('residential', 'h5', 'house', 520, 480),
      spot('residential', 'h6', 'house', 725, 525),
      spot('residential', 'h7', 'house', 460, 610),
      spot('residential', 'h8', 'house', 550, 670),
      spot('residential', 'h9', 'house', 650, 760),
      spot('residential', 'h10', 'house', 375, 745),
      spot('residential', 'h11', 'house', 1080, 440),
      spot('residential', 'h12', 'house', 1110, 625),
      spot('residential', 'h13', 'house', 1350, 545),
      spot('residential', 'h14', 'house', 840, 855),
      spot('residential', 'h15', 'house', 1265, 975),
      spot('residential', 'h16', 'house', 1060, 1090),
    ],
  },
};

/** The kind's name, numbered when the sector has more than one of that kind ("House 4"). */
export function spotLabel(view: SectorView, s: Spot, name: (kind: SpotKind) => string): string {
  const same = view.spots.filter((x) => x.kind === s.kind);
  return same.length > 1 ? `${name(s.kind)} ${String(same.indexOf(s) + 1)}` : name(s.kind);
}
