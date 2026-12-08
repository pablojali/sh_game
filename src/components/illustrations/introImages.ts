import earthquake1 from '@/assets/intro/earthquake-1.webp';
import earthquake3 from '@/assets/intro/earthquake-3.webp';
import earthquake4 from '@/assets/intro/earthquake-4.webp';
import earthquake5 from '@/assets/intro/earthquake-5.webp';
import { DISASTER_IMAGES } from './disasterImages';

/** Illustrations of the opening sequences (portrait, 560×1003), by the key a slide names. */
export const INTRO_IMAGES: Partial<Record<string, string>> = {
  ...DISASTER_IMAGES,
  'earthquake-1': earthquake1,
  'earthquake-3': earthquake3,
  'earthquake-4': earthquake4,
  'earthquake-5': earthquake5,
};
