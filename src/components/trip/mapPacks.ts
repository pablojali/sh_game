import type { SectorId } from '@/types/config.types';
import earthquakeMap from '@/assets/map/exploration-map.webp';
import { SECTOR_VIEWS, type SectorView } from './sectorSpots';

export interface Area {
  /** Outline of the sector on the picture. */
  points: string;
  /** The label box painted on the picture (covered by the translated one): x, y, w, h. */
  label: [number, number, number, number];
}

const EARTHQUAKE_AREAS: Record<SectorId, Area> = {
  residential: {
    points:
      '420,240 445,140 560,95 660,75 800,85 870,150 915,270 880,330 800,370 700,378 620,350 520,320',
    label: [614, 186, 204, 62],
  },
  commercial: {
    points:
      '805,385 830,345 1000,260 1160,220 1340,250 1385,330 1350,420 1200,530 1120,565 970,530 830,450',
    label: [1020, 318, 226, 67],
  },
  industrial: {
    points:
      '265,620 300,575 430,535 560,490 650,480 800,620 845,650 820,760 740,840 560,850 420,810 285,680',
    label: [435, 600, 219, 65],
  },
  medical: {
    points: '845,740 880,620 1000,575 1350,640 1400,700 1370,810 1250,910 1150,895 950,830',
    label: [1053, 658, 197, 68],
  },
};

/** A scenario's town map: the picture, the sectors outlined on it, and each sector's close-up. */
export interface MapPack {
  image: string;
  /** The picture's own size: areas and labels are drawn in its pixels. */
  width: number;
  height: number;
  areas: Record<SectorId, Area>;
  /** The picture's English captions (x, y, w, h), covered by translated ones. */
  captions: Record<'title' | 'shelter' | 'info', [number, number, number, number]>;
  /** Close-ups with the places to search; a sector without one is planned from the town map. */
  sectors: Partial<Record<SectorId, SectorView>>;
}

const EARTHQUAKE_MAP: MapPack = {
  image: earthquakeMap,
  width: 1536,
  height: 1024,
  areas: EARTHQUAKE_AREAS,
  captions: { title: [22, 17, 480, 88], shelter: [150, 322, 112, 46], info: [20, 906, 483, 84] },
  sectors: SECTOR_VIEWS,
};

const MAPS: Record<string, MapPack> = { earthquake: EARTHQUAKE_MAP };

/** Each scenario's map, by scenario id; one without its own yet borrows the earthquake town. */
export function mapPack(scenarioId: string): MapPack {
  return MAPS[scenarioId] ?? EARTHQUAKE_MAP;
}
