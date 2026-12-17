import type { AdsConfig } from './ads';

/**
 * AdMob in the Android app: which ad units to ask for, decided from data/ads/ads.json (no plugin code
 * here; the calls are in ./admobNative.ts, loaded only in the app).
 *
 * While `admob.live` is off (the app is only for testers), the app asks for Google's sample units
 * and flags every request as a test: testers never see, nor click, a real ad, which AdMob would
 * count as invalid traffic. Turning it on (Studio → Ads) uses the real units.
 */

/** Google's sample ad units (https://developers.google.com/admob/android/test-ads). */
export const TEST_UNITS = {
  banner: 'ca-app-pub-3940256099942544/6300978111',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
} as const;

export interface AdMobUnits {
  banner: string | null;
  rewarded: string | null;
  /** Test ads only (Google's sample units, every request flagged as a test). */
  testing: boolean;
}

const filled = (id: string) => (id.trim() ? id.trim() : null);

/** The units to load, or null when AdMob is not set up (no app id): the house ads stay. */
export function admobUnits(config: AdsConfig): AdMobUnits | null {
  const a = config.admob;
  if (!filled(a.appId)) return null;
  if (!a.live) return { banner: TEST_UNITS.banner, rewarded: TEST_UNITS.rewarded, testing: true };
  const banner = filled(a.bannerUnitId);
  const rewarded = filled(a.rewardedUnitId);
  return banner || rewarded ? { banner, rewarded, testing: false } : null;
}

/** Inside the Android app (Capacitor), where AdMob can run. */
export function inNativeApp(): boolean {
  return typeof window !== 'undefined' && 'Capacitor' in window;
}

/** Ask for non-personalised ads (npa=1) unless the player allowed personalised ones. */
export function nonPersonalised(consent: { personalisedAds: boolean }): boolean {
  return !consent.personalisedAds;
}
