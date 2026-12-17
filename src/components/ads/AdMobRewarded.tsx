import { t } from '@/i18n/i18n';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { ADS, rewardedSource } from './ads';
import { RewardedVideo } from './RewardedVideo';
import { loadAdMob } from './useAdMob';
import styles from './Ads.module.css';

/**
 * The rewarded video in the Android app: an AdMob video, full screen. The reward comes only from
 * AdMob's reward event (watched to the end). If AdMob has no video or fails, the house clip plays
 * instead (when one is configured); the player can always give up waiting.
 */
export function AdMobRewarded({
  onReward,
  onClose,
}: {
  onReward: () => void;
  onClose: () => void;
}) {
  const [fallback, setFallback] = useState(false);
  const cancelled = useRef(false);
  const live = useRef(true);
  const reward = useRef(onReward);
  const close = useRef(onClose);
  useEffect(() => {
    reward.current = onReward;
    close.current = onClose;
  });

  useEffect(() => {
    live.current = true;
    cancelled.current = false;
    void loadAdMob()
      .then(({ playAdMobRewarded }) =>
        playAdMobRewarded(
          () => {
            if (live.current) reward.current();
          },
          () => cancelled.current,
        ),
      )
      .catch(() => 'failed' as const)
      .then((outcome) => {
        if (!live.current || cancelled.current || outcome === 'rewarded') return;
        if (outcome === 'failed' && rewardedSource(ADS) !== null) setFallback(true);
        else close.current();
      });
    return () => {
      live.current = false;
    };
  }, []);

  if (fallback) return <RewardedVideo onReward={onReward} onClose={onClose} />;
  return (
    <div
      className={styles.video}
      role="dialog"
      aria-modal="true"
      aria-label={t('ads.sponsoredVideo')}
    >
      <div className={styles.screen}>
        <span className={styles.adTag}>Sponsored</span>
        <p className={styles.videoTitle}>{t('ads.loadingVideo')}</p>
      </div>
      <div className={styles.videoActions}>
        <Button
          variant="ghost"
          onClick={() => {
            cancelled.current = true;
            onClose();
          }}
        >
          {t('ads.closeNoReward')}
        </Button>
      </div>
    </div>
  );
}
