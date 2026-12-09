import { dataValues } from '@/data/files';

/**
 * The trip waiting screen and its advertising, configured in `data/ads/ads.json` (editable in the Studio).
 *
 * - Banner: our own rotating promos (`house`), or any HTML/JS snippet (`html`) run in a sandboxed
 *   frame, for a direct deal or an ad tag.
 * - Rewarded video: the stand-in countdown (`house`), a video file (`video`: the reward comes when
 *   it ends), or an HTML/JS snippet (`html`) that grants the reward by posting
 *   `{ type: 'shelter:reward' }` to its parent (or after `minMs`).
 * - AdMob ids are kept for the native app (Capacitor), not used on the web.
 */

export interface HousePromo {
  title: string;
  text: string;
  cta: string;
}

export interface AdsConfig {
  waitMs: number;
  tripScreen: {
    title: string;
    lines: string[];
    returningTitle: string;
    returningText: string;
    videoButton: string;
    rewardText: string;
    claimedText: string;
  };
  banner: { mode: string; rotateMs: number; html: string; promos: HousePromo[] };
  rewarded: { mode: string; minMs: number; videoUrl: string; html: string; claimLabel: string };
  admob: { appId: string; bannerUnitId: string; rewardedUnitId: string };
}

export const ADS: AdsConfig = dataValues().ads;

/** The message a rewarded-video snippet posts to say the reward was earned. */
export const REWARD_MESSAGE = 'shelter:reward';
