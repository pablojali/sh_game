import { describe, expect, it } from 'vitest';
import { ADS, rewardedSource, type AdsConfig } from './ads.ts';
import { TEST_UNITS, admobUnits, inNativeApp, nonPersonalised } from './admob.ts';

const withRewarded = (rewarded: Partial<AdsConfig['rewarded']>): AdsConfig => ({
  ...ADS,
  rewarded: { ...ADS.rewarded, ...rewarded },
});

describe('Rewarded ads', () => {
  it('are offered only when a clip is configured', () => {
    expect(rewardedSource(withRewarded({ mode: 'off' }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'house', minMs: 0 }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'house', minMs: 8000 }))).toBe('house');
    expect(rewardedSource(withRewarded({ mode: 'video', videoUrl: ' ' }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'video', videoUrl: 'https://x/ad.mp4' }))).toBe(
      'video',
    );
    expect(rewardedSource(withRewarded({ mode: 'html', html: '<script></script>' }))).toBe('html');
  });

  it('ship with our own clip until an ad network is set up', () => {
    expect(rewardedSource(ADS)).toBe('house');
    expect(ADS.banner.promos.some((p) => /your ad here/i.test(p.title))).toBe(false);
  });
});

const withAdmob = (admob: Partial<AdsConfig['admob']>): AdsConfig => ({
  ...ADS,
  admob: { ...ADS.admob, ...admob },
});

describe('AdMob (Android app)', () => {
  it('ships with test ads: Google sample units, flagged as tests', () => {
    expect(ADS.admob.live).toBe(false);
    expect(ADS.admob.appId).toMatch(/^ca-app-pub-\d+~\d+$/);
    expect(admobUnits(ADS)).toEqual({
      banner: TEST_UNITS.banner,
      rewarded: TEST_UNITS.rewarded,
      testing: true,
    });
  });

  it('uses the real units only once live', () => {
    expect(admobUnits(withAdmob({ live: true }))).toEqual({
      banner: ADS.admob.bannerUnitId,
      rewarded: ADS.admob.rewardedUnitId,
      testing: false,
    });
    expect(admobUnits(withAdmob({ live: true, bannerUnitId: '' }))?.banner).toBeNull();
    expect(admobUnits(withAdmob({ live: true, bannerUnitId: '', rewardedUnitId: ' ' }))).toBeNull();
  });

  it('is off without an app id, and not in a browser', () => {
    expect(admobUnits(withAdmob({ appId: '' }))).toBeNull();
    expect(inNativeApp()).toBe(false);
  });

  it('asks for non-personalised ads unless the player allowed personalised ones', () => {
    expect(nonPersonalised({ personalisedAds: false })).toBe(true);
    expect(nonPersonalised({ personalisedAds: true })).toBe(false);
  });
});
