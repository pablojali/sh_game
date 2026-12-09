import { dataValues } from '@/data/files';

/**
 * The trip waiting screen and its advertising, configured in `data/ads/ads.json` (editable in the Studio).
 *
 * - Banner: our own rotating promos (`house`), or any HTML/JS snippet (`html`) run in a sandboxed
 *   frame, for a direct deal or an ad tag.
 * - Rewarded video: none (`off`), a video file (`video`: the reward comes when it has played to
 *   the end), or an HTML/JS snippet (`html`) that grants the reward only by posting
 *   `{ type: 'shelter:reward' }` to its parent.
 * - AdMob ids are kept for the native app (Capacitor), not used on the web.
 *
 * Ads are independent of the engine: nothing is shown offline, nothing is simulated, a reward
 * is never granted without the ad confirming it, and an ad that fails never holds up a trip.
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
  rewarded: { mode: string; videoUrl: string; html: string; claimLabel: string };
  admob: { appId: string; bannerUnitId: string; rewardedUnitId: string };
}

export const ADS: AdsConfig = dataValues().ads;

/** The message a rewarded-video snippet posts to say the reward was earned. */
export const REWARD_MESSAGE = 'shelter:reward';

/** Which real rewarded ad is configured, if any. */
export function rewardedSource(config: AdsConfig): 'video' | 'html' | null {
  const r = config.rewarded;
  if (r.mode === 'video' && r.videoUrl.trim()) return 'video';
  if (r.mode === 'html' && r.html.trim()) return 'html';
  return null;
}
