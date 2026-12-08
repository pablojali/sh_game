import earthquake from '@/assets/disasters/earthquake.webp';
import meteor from '@/assets/disasters/meteor.webp';
import tsunami from '@/assets/disasters/tsunami.webp';
import volcano from '@/assets/disasters/volcano.webp';

/** Illustrations of each disaster, by scenario id. Disasters without one use `DisasterArt`. */
export const DISASTER_IMAGES: Partial<Record<string, string>> = {
  earthquake,
  tsunami,
  meteor,
  volcano,
};
