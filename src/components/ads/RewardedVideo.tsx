import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { ADS, REWARD_MESSAGE, type AdsConfig } from './ads';
import styles from './Ads.module.css';

/**
 * A rewarded video. Closing early gives nothing, as with real rewarded ads.
 * - house: a stand-in that plays for `minMs`;
 * - video: a video file; the reward comes when it ends;
 * - html: a snippet in a sandboxed frame; the reward comes when it posts `shelter:reward`, or
 *   after `minMs`.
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
  const mode =
    r.mode === 'video' && r.videoUrl.trim()
      ? 'video'
      : r.mode === 'html' && r.html.trim()
        ? 'html'
        : 'house';
  const [elapsed, setElapsed] = useState(0);
  const [videoDone, setVideoDone] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [posted, setPosted] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const timed = mode !== 'video' || videoFailed;
  const done = timed ? elapsed >= r.minMs || posted : videoDone;

  useEffect(() => {
    if (done || !timed) return;
    const id = setInterval(() => setElapsed((t) => t + 100), 100);
    return () => clearInterval(id);
  }, [done, timed]);
  useEffect(() => {
    if (mode !== 'html') return;
    const onMessage = (e: MessageEvent) => {
      const data: unknown = e.data;
      if (
        e.source === frame.current?.contentWindow &&
        (data === REWARD_MESSAGE ||
          (typeof data === 'object' &&
            data !== null &&
            (data as { type?: unknown }).type === REWARD_MESSAGE))
      )
        setPosted(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode]);

  const progress = timed ? Math.min(1, elapsed / Math.max(1, r.minMs)) : videoProgress;
  const left = Math.max(0, Math.ceil((r.minMs - elapsed) / 1000));
  return (
    <div className={styles.video} role="dialog" aria-modal="true" aria-label="Sponsored video">
      <div className={styles.screen}>
        <span className={styles.adTag}>Sponsored</span>
        {mode === 'video' && !videoFailed ? (
          <video
            className={styles.media}
            src={r.videoUrl}
            autoPlay
            playsInline
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) setVideoProgress(v.currentTime / v.duration);
            }}
            onEnded={() => setVideoDone(true)}
            onError={() => setVideoFailed(true)}
          />
        ) : mode === 'html' ? (
          <iframe
            ref={frame}
            className={styles.media}
            title="Sponsored video"
            srcDoc={r.html}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            allow="autoplay"
          />
        ) : (
          <>
            <p className={styles.videoTitle}>Your video ad here</p>
            <p className={styles.videoText}>
              A 5–30 s rewarded video from the ad network plays in this space.
            </p>
          </>
        )}
        <div className={styles.videoBar}>
          <div style={{ width: `${String(progress * 100)}%` }} />
        </div>
      </div>
      <div className={styles.videoActions}>
        {done ? (
          <Button data-autofocus onClick={onReward}>
            {r.claimLabel}
          </Button>
        ) : (
          <>
            {timed && <span className={styles.videoLeft}>Reward in {left} s</span>}
            <Button variant="ghost" onClick={onClose}>
              Close (no reward)
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
