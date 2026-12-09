import { useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { ADS } from './ads';
import styles from './Ads.module.css';

/**
 * Stand-in for a rewarded video: plays for `ADS.rewardedMs`, then grants the reward. Closing early
 * gives nothing, as with real rewarded ads.
 */
export function RewardedVideo({
  onReward,
  onClose,
}: {
  onReward: () => void;
  onClose: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const done = elapsed >= ADS.rewardedMs;
  useEffect(() => {
    if (done) return;
    const id = setInterval(() => setElapsed((t) => t + 100), 100);
    return () => clearInterval(id);
  }, [done]);
  const left = Math.ceil((ADS.rewardedMs - elapsed) / 1000);
  return (
    <div className={styles.video} role="dialog" aria-modal="true" aria-label="Sponsored video">
      <div className={styles.screen}>
        <span className={styles.adTag}>Sponsored</span>
        <p className={styles.videoTitle}>Your video ad here</p>
        <p className={styles.videoText}>
          A 5–30 s rewarded video from the ad network plays in this space.
        </p>
        <div className={styles.videoBar}>
          <div style={{ width: `${String(Math.min(100, (elapsed / ADS.rewardedMs) * 100))}%` }} />
        </div>
      </div>
      <div className={styles.videoActions}>
        {done ? (
          <Button data-autofocus onClick={onReward}>
            Claim the relief crate
          </Button>
        ) : (
          <>
            <span className={styles.videoLeft}>Reward in {left} s</span>
            <Button variant="ghost" onClick={onClose}>
              Close (no reward)
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
