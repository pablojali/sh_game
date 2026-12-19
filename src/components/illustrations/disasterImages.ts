import earthquakeVideo from '@/assets/disasters/video/earthquake.mp4';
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

/** A short clip of each disaster, played once in its card when it is chosen (no loop). */
export const DISASTER_VIDEOS: Partial<Record<string, string>> = {
  earthquake: earthquakeVideo,
};
