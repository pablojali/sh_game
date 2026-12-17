import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import type { PluginListenerHandle } from '@capacitor/core';
import { readConsent } from '@/app/privacy/consent';
import { ADS, type AdsConfig } from './ads';
import { admobUnits, nonPersonalised } from './admob';

/**
 * Google AdMob in the Android app (loaded only there, see ./useAdMob.ts). The rules:
 * - consent first: Google's UMP form (set up in AdMob → Privacy & messaging) at start when it is
 *   needed, then the SDK; no consent to ask for ads, no AdMob (the house ads stay);
 * - non-personalised ads (npa=1) unless "Allow personalised ads" is ticked (Saves & account);
 * - test ads only while `admob.live` is off (./admob.ts);
 * - the reward is granted only on AdMob's reward event (the video watched to the end);
 * - anything that fails or takes too long resolves to "failed": the caller falls back to the
 *   house ad, and a trip is never held up.
 */

let started: Promise<boolean> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** Consent (UMP), then the SDK. True once ads may be requested. Retried later if it failed. */
export function startAdMob(config: AdsConfig = ADS): Promise<boolean> {
  started ??= (async () => {
    const units = admobUnits(config);
    if (!units) return false;
    let info = await AdMob.requestConsentInfo();
    if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable)
      info = await AdMob.showConsentForm();
    if (!info.canRequestAds) return false;
    await AdMob.initialize({ initializeForTesting: units.testing });
    return true;
  })()
    .catch(() => false)
    .then((ok) => {
      if (!ok) started = null;
      return ok;
    });
  return started;
}

/** Opens Google's privacy options (or the consent form) again, from the Privacy panel. */
export async function openAdPrivacyForm(): Promise<void> {
  try {
    await AdMob.requestConsentInfo();
    await AdMob.showPrivacyOptionsForm();
  } catch {
    await AdMob.showConsentForm().catch(() => undefined);
  }
  started = null;
}

function requestOptions(adId: string, testing: boolean) {
  return { adId, isTesting: testing, npa: nonPersonalised(readConsent()) };
}

/**
 * Shows the AdMob banner along the bottom of the screen. `onLoaded` when an ad is there,
 * `onFailed` when there is none (no consent, no fill, an error). Returns what removes it.
 */
export function showAdMobBanner(
  onLoaded: () => void,
  onFailed: () => void,
  config: AdsConfig = ADS,
): () => void {
  let gone = false;
  const handles: Promise<PluginListenerHandle>[] = [];
  const fail = () => {
    if (!gone) onFailed();
  };
  void (async () => {
    const units = admobUnits(config);
    if (!units?.banner || !(await withTimeout(startAdMob(config), 8000, false)) || gone)
      return fail();
    handles.push(
      AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
        if (!gone) onLoaded();
      }),
      AdMob.addListener(BannerAdPluginEvents.FailedToLoad, fail),
    );
    await AdMob.showBanner({
      ...requestOptions(units.banner, units.testing),
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
    });
    if (gone) await AdMob.removeBanner();
  })().catch(fail);
  return () => {
    gone = true;
    void AdMob.removeBanner().catch(() => undefined);
    for (const h of handles) void h.then((x) => x.remove()).catch(() => undefined);
  };
}

export type RewardedOutcome = 'rewarded' | 'closed' | 'failed';

/**
 * Loads and plays an AdMob rewarded video. `onReward` runs only on AdMob's reward event (once).
 * `cancelled()` is checked before the video starts: the player gave up waiting for it.
 */
export async function playAdMobRewarded(
  onReward: () => void,
  cancelled: () => boolean = () => false,
  config: AdsConfig = ADS,
): Promise<RewardedOutcome> {
  const units = admobUnits(config);
  if (!units?.rewarded || !(await withTimeout(startAdMob(config), 8000, false))) return 'failed';
  let rewarded = false;
  let showed = false;
  const handles: Promise<PluginListenerHandle>[] = [];
  try {
    const ended = new Promise<'closed' | 'failed'>((resolve) => {
      handles.push(
        AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
          if (rewarded) return;
          rewarded = true;
          onReward();
        }),
        AdMob.addListener(RewardAdPluginEvents.Showed, () => {
          showed = true;
        }),
        AdMob.addListener(RewardAdPluginEvents.Dismissed, () => resolve('closed')),
        AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => resolve('failed')),
      );
    });
    await Promise.all(handles);
    const loaded = await withTimeout(
      AdMob.prepareRewardVideoAd({
        ...requestOptions(units.rewarded, units.testing),
        // Full screen over the game, which hides the system bars.
        immersiveMode: true,
      }).then(() => true),
      12000,
      false,
    );
    if (!loaded || cancelled()) return 'failed';
    // Asked to play but never on screen: give up rather than hold the trip.
    const watchdog = new Promise<'failed'>((resolve) =>
      setTimeout(() => {
        if (!showed) resolve('failed');
      }, 10000),
    );
    AdMob.showRewardVideoAd().catch(() => undefined);
    const end = await Promise.race([ended, watchdog]);
    return rewarded ? 'rewarded' : end;
  } catch {
    return rewarded ? 'rewarded' : 'failed';
  } finally {
    for (const h of handles) void h.then((x) => x.remove()).catch(() => undefined);
  }
}
