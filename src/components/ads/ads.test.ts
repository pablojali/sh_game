import { describe, expect, it } from 'vitest';
import { ADS, rewardedSource, type AdsConfig } from './ads.ts';

const withRewarded = (rewarded: Partial<AdsConfig['rewarded']>): AdsConfig => ({
  ...ADS,
  rewarded: { ...ADS.rewarded, ...rewarded },
});

describe('Rewarded ads', () => {
  it('are offered only when a real ad is configured (no stand-in)', () => {
    expect(rewardedSource(withRewarded({ mode: 'off' }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'house' }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'video', videoUrl: ' ' }))).toBeNull();
    expect(rewardedSource(withRewarded({ mode: 'video', videoUrl: 'https://x/ad.mp4' }))).toBe(
      'video',
    );
    expect(rewardedSource(withRewarded({ mode: 'html', html: '<script></script>' }))).toBe('html');
  });

  it('ship switched off until a real ad is set up', () => {
    expect(rewardedSource(ADS)).toBeNull();
    expect(ADS.banner.promos.some((p) => /your ad here/i.test(p.title))).toBe(false);
  });
});
