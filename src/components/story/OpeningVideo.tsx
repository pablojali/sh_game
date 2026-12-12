import { useEffect, useRef, useState } from 'react';
import { t } from '@/i18n/i18n';
import styles from './OpeningVideo.module.css';

/**
 * The scenario's opening video, full screen, before the narrated intro (Studio: the scenario's
 * Visuals, `opening`). It plays with sound when the browser allows, else muted with a button to
 * turn the sound on. Skip, Esc, the end of the clip or a load error go on to the intro.
 */
export function OpeningVideo({ src, onDone }: { src: string; onDone: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // A new game starts from a click, so sound is usually allowed; if not, play muted.
    video.play().catch(() => {
      video.muted = true;
      setMuted(true);
      video.play().catch(onDone);
    });
  }, [onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('story.opening')}
    >
      <video
        ref={ref}
        className={styles.video}
        src={src}
        playsInline
        preload="auto"
        onEnded={onDone}
        onError={onDone}
      />
      <div className={styles.actions}>
        {muted && (
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              const video = ref.current;
              if (!video) return;
              video.muted = false;
              setMuted(false);
            }}
          >
            {t('story.soundOn')}
          </button>
        )}
        <button type="button" className={styles.button} data-autofocus onClick={onDone}>
          {t('story.skip')}
        </button>
      </div>
    </div>
  );
}
