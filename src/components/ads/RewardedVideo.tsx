import { t } from '@/i18n/i18n';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { ADS, REWARD_MESSAGE, rewardedSource, type AdsConfig } from './ads';
import styles from './Ads.module.css';

/**
 * A rewarded video. The reward is granted only once it was watched:
 * - house: our own clip, after it has played for `minMs`;
 * - video: the file played to its end;
 * - html: the snippet posted `shelter:reward` (e.g. from the ad network's reward callback).
 * Closing early, a video that fails to load or a snippet that never confirms gives nothing,
 * and the game goes on as usual. Only shown when an ad is configured and the device is online.
 */
export function RewardedVideo({
  onReward,
  onClose,
  config = ADS,
}: {
  onReward: () => void;
  onClose: () => void;
  config?: AdsConfig;
}) {
  const r = config.rewarded;
  const source = rewardedSource(config);
  const [earned, setEarned] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(source === null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (source !== 'house') return;
    const started = performance.now();
    const id = setInterval(() => {
      const t = performance.now() - started;
      setElapsed(t);
      setProgress(Math.min(1, t / r.minMs));
      if (t >= r.minMs) {
        setEarned(true);
        clearInterval(id);
      }
    }, 100);
    return () => clearInterval(id);
  }, [source, r.minMs]);

  useEffect(() => {
    if (source !== 'html') return;
    const onMessage = (e: MessageEvent) => {
      const data: unknown = e.data;
      if (
        e.source === frame.current?.contentWindow &&
        (data === REWARD_MESSAGE ||
          (typeof data === 'object' &&
            data !== null &&
            (data as { type?: unknown }).type === REWARD_MESSAGE))
      )
        setEarned(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [source]);

  return (
    <div className={styles.video} role="dialog" aria-modal="true" aria-label="Sponsored video">
      <div className={styles.screen}>
        <span className={styles.adTag}>Sponsored</span>
        {failed ? (
          <>
            <p className={styles.videoTitle}>The video could not be loaded</p>
            <p className={styles.videoText}>No reward this time. Your trip goes on as usual.</p>
          </>
        ) : source === 'house' ? (
          <>
            <p className={styles.videoTitle}>{r.houseTitle}</p>
            <p className={styles.videoText}>{r.houseText}</p>
          </>
        ) : source === 'video' ? (
          <video
            className={styles.media}
            src={r.videoUrl}
            autoPlay
            playsInline
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) setProgress(v.currentTime / v.duration);
            }}
            onEnded={(e) => {
              // Played to the end, not skipped: the element has no controls to seek with.
              const v = e.currentTarget;
              if (v.duration > 0 && v.currentTime >= v.duration - 0.5) setEarned(true);
            }}
            onError={() => setFailed(true)}
          />
        ) : (
          <iframe
            ref={frame}
            className={styles.media}
            title={t('ads.sponsoredVideo')}
            srcDoc={r.html}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            allow="autoplay"
          />
        )}
        {(source === 'video' || source === 'house') && !failed && (
          <div className={styles.videoBar}>
            <div style={{ width: `${String(progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className={styles.videoActions}>
        {earned ? (
          <Button data-autofocus onClick={onReward}>
            {r.claimLabel}
          </Button>
        ) : (
          <>
            {source === 'house' && !failed && (
              <span className={styles.videoLeft}>
                {t('ads.rewardIn', {
                  seconds: Math.max(0, Math.ceil((r.minMs - elapsed) / 1000)),
                })}
              </span>
            )}
            <Button variant="ghost" onClick={onClose}>
              {failed ? t('ads.close') : t('ads.closeNoReward')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
