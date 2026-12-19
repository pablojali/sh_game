import { useEffect, useRef, useState } from 'react';
import { formatCredits } from '@/app/format';
import { scenarioList } from '@/data/content';
import { Icon } from '@/components/icons/Icon';
import { DISASTER_IMAGES, DISASTER_VIDEOS } from '@/components/illustrations/disasterImages';
import { useT } from '@/i18n/useT';
import { useBilling } from '@/app/player/playerContext';
import styles from './NewGamePage.module.css';

/**
 * The disaster's clip in place of its picture, on its first frame until played. Each change of
 * `plays` (a tap on the card) plays it once from the start, with sound when the browser allows
 * (a tap allows it), else muted. It stays on its last frame.
 */
function CardClip({ src, poster, plays }: { src: string; poster: string; plays: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || plays === 0) return;
    video.currentTime = 0;
    video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => undefined);
    });
  }, [plays]);
  return (
    <video
      ref={ref}
      className={styles.clip}
      src={src}
      poster={poster}
      playsInline
      preload="metadata"
      aria-hidden="true"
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
  // Taps on each card: every tap plays its clip again. A disaster still to come cannot be chosen,
  // but its clip plays.
  const [plays, setPlays] = useState<Record<string, number>>({});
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
        const played = (plays[s.id] ?? 0) > 0;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-disabled={!s.available}
            className={styles.card}
            data-active={active}
            data-playing={played}
            onClick={() => {
              if (s.available) onSelect(active ? null : s.id);
              // Choosing plays the clip; taking the choice back does not.
              if (!s.available || !active) setPlays((p) => ({ ...p, [s.id]: (p[s.id] ?? 0) + 1 }));
            }}
          >
            <span className={styles.art}>
              {clip ? (
                <CardClip src={clip.src} poster={clip.poster} plays={plays[s.id] ?? 0} />
              ) : (
                <img src={DISASTER_IMAGES[s.id]} alt="" loading="lazy" />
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
