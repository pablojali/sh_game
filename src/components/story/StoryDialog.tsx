import { useEffect, useRef, type ReactNode } from 'react';
import type { SceneId, SpeakerId } from '@/types/story.types';
import { Icon } from '@/components/icons/Icon';
import { t } from '@/i18n/i18n';
import { characterFor } from './characters';
import { Scene } from './Scene';
import styles from './StoryDialog.module.css';

export interface StoryDialogProps {
  /** Illustration across the top. */
  scene?: SceneId | undefined;
  /** A picture to show in place of the drawn scene. */
  image?: string | undefined;
  /** `image` is a video: it plays silently, looped, in place of the picture. */
  video?: boolean | undefined;
  /** "tall": a portrait picture shown whole in a column on the right instead of a strip on top. */
  imageLayout?: 'strip' | 'tall' | undefined;
  /** Character portrait on the left; their name heads the text. */
  speaker?: SpeakerId | undefined;
  /** The speaker is there in person: shown full length, if they have such a picture. */
  inPerson?: boolean | undefined;
  /** Small line above the title (e.g. "Radio · 20:00"). */
  kicker?: string | undefined;
  title?: string | undefined;
  text: string;
  tone?: 'good' | 'bad' | undefined;
  /** A radio transmission: marked with a radio and an on-air light. */
  variant?: 'radio' | undefined;
  /** Buttons, right-aligned. The one marked `data-autofocus` (else the first) receives focus. */
  actions: ReactNode;
  /** Clicking the text area (not a button) advances — used by the intro. */
  onAdvance?: (() => void) | undefined;
  footer?: ReactNode;
  /** More content under the text (e.g. the choices before a trip, or its summary). */
  children?: ReactNode;
}

/** A modal story beat: an optional scene, an optional speaker and a line of text. */
export function StoryDialog({
  scene,
  image,
  video = false,
  imageLayout = 'strip',
  speaker,
  inPerson = false,
  kicker,
  title,
  text,
  tone,
  variant,
  actions,
  onAdvance,
  footer,
  children,
}: StoryDialogProps) {
  const character = speaker ? characterFor(speaker) : null;
  // Portrait picture on the right; the speaker then stands under their words, not in a column.
  const tall = Boolean(image) && imageLayout === 'tall';
  const figure = inPerson ? character?.figure : undefined;
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = actionsRef.current;
    (
      root?.querySelector<HTMLButtonElement>('[data-autofocus]') ?? root?.querySelector('button')
    )?.focus();
  }, [text]);

  return (
    <div className={styles.backdrop}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? character?.name ?? 'Message'}
        data-speaker={character ? 'yes' : 'no'}
        data-figure={figure ? 'yes' : undefined}
        data-scene={scene || image ? 'yes' : 'no'}
        data-layout={tall ? 'tall' : undefined}
        data-tone={tone}
        data-variant={variant}
      >
        {character && !tall && (
          <div className={styles.portrait}>
            <img src={figure ?? character.image} alt={character.name} />
          </div>
        )}
        <div className={styles.main}>
          {image && imageLayout === 'tall' ? null : image ? (
            <div className={styles.scene}>
              {video ? (
                <video
                  className={styles.picture}
                  data-video="yes"
                  src={image}
                  autoPlay
                  muted
                  loop
                  playsInline
                />
              ) : (
                <img className={styles.picture} src={image} alt="" />
              )}
            </div>
          ) : (
            scene && (
              <div className={styles.scene}>
                <Scene id={scene} />
              </div>
            )
          )}
          <div
            className={styles.body}
            onClick={onAdvance}
            data-clickable={onAdvance ? 'yes' : 'no'}
          >
            {variant === 'radio' ? (
              <p className={styles.onAir}>
                <span className={styles.radioIcon}>
                  <Icon name="radio" size={16} />
                </span>
                <span className={styles.kicker}>{kicker ?? t('story.radio')}</span>
                <span className={styles.light} aria-hidden="true">
                  {t('radio.onAirLight')}
                </span>
              </p>
            ) : (
              kicker && <p className={styles.kicker}>{kicker}</p>
            )}
            {character && (
              <p className={styles.who}>
                <strong>{character.name}</strong> · {character.role}
              </p>
            )}
            {title && <h2 className={styles.title}>{title}</h2>}
            <p key={text} className={styles.text}>
              {text}
            </p>
            {children}
            {character && tall && (
              <div className={styles.presenter}>
                <img src={character.image} alt={character.name} />
              </div>
            )}
          </div>
          <div className={styles.bar}>
            <div className={styles.footer}>{footer}</div>
            <div className={styles.actions} ref={actionsRef}>
              {actions}
            </div>
          </div>
        </div>
        {image && imageLayout === 'tall' && (
          <div className={styles.tall}>
            <img key={image} className={styles.tallPicture} src={image} alt="" />
          </div>
        )}
      </div>
    </div>
  );
}
