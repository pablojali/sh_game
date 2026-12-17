import { gameValues } from '@/data/files';

/**
 * The trip waiting screen and its advertising, configured in `data/ads/ads.json` (editable in the Studio).
 *
 * - Banner: our own rotating promos (`house`), or any HTML/JS snippet (`html`) run in a sandboxed
 *   frame, for a direct deal or an ad tag.
 * - Rewarded video: none (`off`), our own clip (`house`: a short message that plays for `minMs`
 *   before the reward, until an ad network is set up), a video file (`video`: the reward comes
 *   when it has played to the end), or an HTML/JS snippet (`html`) that grants the reward only
 *   by posting `{ type: 'shelter:reward' }` to its parent.
 * - AdMob (`admob`): only in the Android app (Capacitor), for the banner and the rewarded video;
 *   the web keeps the house ads. `live: false` asks Google for test ads (see ./admob.ts).
 *
 * Ads are independent of the engine: nothing is shown offline, a reward is never granted
 * before the clip has played through, and an ad that fails never holds up a trip.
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
  rewarded: {
    mode: string;
    /** How long the house clip plays before the reward (ms). */
    minMs: number;
    houseTitle: string;
    houseText: string;
    videoUrl: string;
    html: string;
    claimLabel: string;
  };
  admob: {
    /** Real ads. Off while the app is only for testers: their clicks on real ads count as invalid. */
    live: boolean;
    appId: string;
    bannerUnitId: string;
    rewardedUnitId: string;
  };
}

export const ADS: AdsConfig = gameValues().ads;

/** The message a rewarded-video snippet posts to say the reward was earned. */
export const REWARD_MESSAGE = 'shelter:reward';

/** Which rewarded clip is configured, if any. */
export function rewardedSource(config: AdsConfig): 'house' | 'video' | 'html' | null {
  const r = config.rewarded;
  if (r.mode === 'house' && r.minMs > 0) return 'house';
  if (r.mode === 'video' && r.videoUrl.trim()) return 'video';
  if (r.mode === 'html' && r.html.trim()) return 'html';
  return null;
}
