import { describe, expect, it } from 'vitest';
import { ADS, rewardedSource, type AdsConfig } from './ads.ts';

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
