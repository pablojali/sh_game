import earthquakePoster from '@/assets/disasters/video/earthquake-poster.webp';
import meteorPoster from '@/assets/disasters/video/meteor-poster.webp';
import nuclearPoster from '@/assets/disasters/video/nuclear-poster.webp';
import tsunamiPoster from '@/assets/disasters/video/tsunami-poster.webp';
import volcanoPoster from '@/assets/disasters/video/volcano-poster.webp';
import earthquakeVideo from '@/assets/disasters/video/earthquake.mp4';
import meteorVideo from '@/assets/disasters/video/meteor.mp4';
import nuclearVideo from '@/assets/disasters/video/nuclear.mp4';
import tsunamiVideo from '@/assets/disasters/video/tsunami.mp4';
import volcanoVideo from '@/assets/disasters/video/volcano.mp4';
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

/**
 * A short clip of each disaster, shown in its card in place of the picture: its first frame is
 * the poster (no grey placeholder while it loads) and each tap plays it once from the start.
 */
export const DISASTER_VIDEOS: Partial<Record<string, { src: string; poster: string }>> = {
  earthquake: { src: earthquakeVideo, poster: earthquakePoster },
  tsunami: { src: tsunamiVideo, poster: tsunamiPoster },
  volcano: { src: volcanoVideo, poster: volcanoPoster },
  nuclear: { src: nuclearVideo, poster: nuclearPoster },
  meteor: { src: meteorVideo, poster: meteorPoster },
};
