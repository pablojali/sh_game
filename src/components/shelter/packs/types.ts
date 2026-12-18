import type { OccupantSpot } from '../shelterViewModel';

/**
 * Every shelter painting shares one frame, so the survivor, the surface visitors and the HUD line
 * up whatever the disaster: 1376×768 view units, the surface (feet up there) at GROUND_Y and the
 * shelter floor (feet inside) at FLOOR. Only what is drawn, and where things sit, changes.
 */
export const GROUND_Y = 152;
export const FLOOR = 652;

/** The layers every shelter picture provides, by name (see scripts/shelter-layers.py). */
export type LayerId =
  | 'sky-day'
  | 'rim'
  | 'base'
  | 'lit'
  | 'solar-panels'
  | 'rain-collector'
  | 'ventilation'
  | 'battery'
  | 'radio'
  | 'medical'
  | 'water-0'
  | 'water-1'
  | 'water-2'
  | 'water-3'
  | 'hatch-open'
  | 'lantern'
  | 'lantern-off'
  | 'wardrobe-open';

/** Fixed spots on the picture: failure marks of each item and the lantern hanging from the ceiling. */
export type MarkId =
  | 'solar'
  | 'rain'
  | 'vent'
  | 'battery'
  | 'radio'
  | 'medical'
  | 'lantern'
  | 'ventGrill'
  | 'filter'
  | 'smoke';

/** Things in the picture the player can click. */
export type HotspotId = 'hatch' | 'radio' | 'journal' | 'medical';

export interface Point {
  x: number;
  y: number;
}

/** One layer, trimmed to its part, and where that part sits in the whole picture. */
export interface Layer extends Point {
  src: string;
  w: number;
  h: number;
}

/** A scenario's shelter: its painting in layers and where things are in it. */
export interface ShelterPack {
  layers: Record<LayerId, Layer>;
  marks: Record<MarkId, Point>;
  /** Where each hotspot's ring sits. */
  hotspots: Record<HotspotId, Point>;
  /** Feet position of the standing survivor for each spot. */
  spots: Record<OccupantSpot, Point>;
  /** Where the survivor comes out on the surface. */
  hatchTop: Point;
  /** In front of the wardrobe, where the survivor gets dressed to go out. */
  wardrobe: Point;
}
