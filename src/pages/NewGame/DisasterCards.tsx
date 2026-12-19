import { useEffect, useRef, useState } from 'react';
import { formatCredits } from '@/app/format';
import { scenarioList } from '@/data/content';
import { Icon } from '@/components/icons/Icon';
import { DISASTER_IMAGES, DISASTER_VIDEOS } from '@/components/illustrations/disasterImages';
import { useT } from '@/i18n/useT';
import { useBilling } from '@/app/player/playerContext';
import styles from './NewGamePage.module.css';

/**
 * The disaster's clip over its picture, played once when the card is chosen, with sound when the
 * browser allows (choosing is a click), else muted. It stays on its last frame; a clip that
 * cannot play is hidden and the picture shows.
 */
function CardClip({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => setFailed(true));
    });
  }, []);
  if (failed) return null;
  return (
    <video
      ref={ref}
      className={styles.clip}
      src={src}
      playsInline
      preload="auto"
      aria-hidden="true"
      onError={() => setFailed(true)}
    />
  );
}

/** The disasters to choose from, as picture cards: on the home screen and in step 1. */
export function DisasterCards({
  selected,
  onSelect,
  className,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  className?: string | undefined;
}) {
  const t = useT();
  const { locked } = useBilling();
  // A disaster still to come cannot be chosen, but tapping it plays its clip (a fresh one each tap).
  const [preview, setPreview] = useState<{ id: string; n: number } | null>(null);
  return (
    <div
      className={[styles.cards, className].filter(Boolean).join(' ')}
      role="radiogroup"
      aria-label={t('newGame.disaster')}
    >
      {scenarioList.map((s) => {
        const active = selected === s.id;
        const paid = s.available && locked(s.id);
        const clip = DISASTER_VIDEOS[s.id];
        const previewing = !s.available && preview?.id === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-disabled={!s.available}
            className={styles.card}
            data-active={active}
            data-playing={previewing}
            onClick={() => {
              if (s.available) onSelect(active ? null : s.id);
              else if (clip) setPreview((p) => ({ id: s.id, n: (p?.n ?? 0) + 1 }));
            }}
          >
            <span className={styles.art}>
              <img src={DISASTER_IMAGES[s.id]} alt="" loading="lazy" />
              {clip && (active || previewing) && (
                <CardClip key={previewing ? (preview?.n ?? 0) : 'chosen'} src={clip} />
              )}
            </span>
            <span className={styles.body}>
              <span className={styles.nameRow}>
                <span className={styles.check} aria-hidden="true">
                  {s.available && !paid ? (
                    active && <Icon name="check" size={16} />
                  ) : (
                    <Icon name="lock" size={14} />
                  )}
                </span>
                <span className={styles.name}>{s.name}</span>
              </span>
              <span className={styles.tagline}>{s.tagline}</span>
              <span className={styles.stats}>
                <span className={styles.days}>{t('common.days', { count: s.durationDays })}</span>
                <span
                  className={styles.pips}
                  role="img"
                  aria-label={t('newGame.difficulty', { level: s.difficulty })}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span key={n} className={styles.pip} data-on={n <= s.difficulty} />
                  ))}
                </span>
                <span className={styles.budget}>{formatCredits(s.budget)}</span>
              </span>
              {!s.available && <span className={styles.soon}>{t('newGame.comingSoon')}</span>}
              {paid && <span className={styles.soon}>{t('newGame.fullGame')}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
