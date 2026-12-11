import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { t } from '@/i18n/i18n';
import { INTRO_IMAGES } from '@/components/illustrations/introImages';
import type { IntroSlide } from '@/types/story.types';
import { StoryDialog } from './StoryDialog';

/** The scenario's opening, narrated slide by slide. Click, Enter or → to advance; Esc skips. */
export function IntroSequence({
  slides,
  values,
  onDone,
}: {
  slides: IntroSlide[];
  values: Record<string, string | number>;
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const last = index >= slides.length - 1;
  const next = useCallback(() => {
    if (last) onDone();
    else setIndex((i) => i + 1);
  }, [last, onDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, onDone]);

  if (!slide) return null;
  const text = slide.text.replace(/\{(\w+)\}/g, (m, key: string) => String(values[key] ?? m));

  return (
    <StoryDialog
      scene={slide.scene}
      image={slide.image ? INTRO_IMAGES[slide.image] : undefined}
      imageLayout="tall"
      speaker={slide.speaker}
      kicker={t('story.emergencyBroadcast')}
      text={text}
      onAdvance={next}
      footer={`${String(index + 1)} / ${String(slides.length)}`}
      actions={
        <>
          {!last && (
            <Button variant="ghost" onClick={onDone}>
              {t('story.skip')}
            </Button>
          )}
          <Button data-autofocus onClick={next}>
            {last ? t('story.enterShelter') : t('story.next')}
          </Button>
        </>
      }
    />
  );
}
