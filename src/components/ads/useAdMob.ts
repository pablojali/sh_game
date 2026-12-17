import { useEffect, useState } from 'react';
import { ADS, type AdsConfig } from './ads';
import { admobUnits, inNativeApp } from './admob';

/** The AdMob code, loaded only in the Android app (never on the web). */
export const loadAdMob = () => import('./admobNative');

/** AdMob's banner unit can be asked for here (the Android app, with AdMob set up). */
export function admobBannerAvailable(config: AdsConfig = ADS): boolean {
  return inNativeApp() && Boolean(admobUnits(config)?.banner);
}

/** AdMob's rewarded unit can be asked for here. */
export function admobRewardedAvailable(config: AdsConfig = ADS): boolean {
  return inNativeApp() && Boolean(admobUnits(config)?.rewarded);
}

/**
 * The AdMob banner while `active` (the trip screen, online): 'loading', then 'shown' (the
 * native banner is along the bottom of the screen) or 'failed'; 'off' on the web or without
 * AdMob. The caller shows the house banner when it is 'off' or 'failed'.
 */
export function useAdMobBanner(active: boolean): 'off' | 'loading' | 'shown' | 'failed' {
  const available = active && admobBannerAvailable();
  const [state, setState] = useState<'loading' | 'shown' | 'failed'>('loading');
  useEffect(() => {
    if (!available) return;
    let remove: (() => void) | null = null;
    let gone = false;
    // No ad after a while: the house banner instead.
    const timer = setTimeout(() => setState((s) => (s === 'loading' ? 'failed' : s)), 9000);
    void loadAdMob()
      .then(({ showAdMobBanner }) => {
        if (gone) return;
        remove = showAdMobBanner(
          () => setState('shown'),
          () => {
            setState('failed');
            remove?.();
          },
        );
      })
      .catch(() => setState('failed'));
    return () => {
      gone = true;
      clearTimeout(timer);
      remove?.();
    };
  }, [available]);
  return available ? state : 'off';
}
