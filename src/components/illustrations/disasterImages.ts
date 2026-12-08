import earthquake from '@/assets/disasters/earthquake.webp';
import meteor from '@/assets/disasters/meteor.webp';
import nuclear from '@/assets/disasters/nuclear.webp';
import tsunami from '@/assets/disasters/tsunami.webp';
import volcano from '@/assets/disasters/volcano.webp';

/** Illustration of each disaster, by scenario id. */
export const DISASTER_IMAGES: Partial<Record<string, string>> = {
  earthquake,
  tsunami,
  volcano,
  nuclear,
  meteor,
};
