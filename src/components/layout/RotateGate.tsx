import { useEffect } from 'react';
import { useGameStore } from '@/app/game/gameContext';
import { useMediaQuery } from '@/app/useMediaQuery';
import { Icon } from '@/components/icons/Icon';
import { useT } from '@/i18n/useT';
import styles from './RotateGate.module.css';

/** Phones held upright: the game screens only work sideways. */
export const PHONE_PORTRAIT = '(orientation: portrait) and (max-width: 900px)';

type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };

function canGoLandscape(): boolean {
  if (typeof document === 'undefined') return false;
  const orientation = screen.orientation as LockableOrientation | undefined;
  return (
    typeof document.documentElement.requestFullscreen === 'function' &&
    typeof orientation?.lock === 'function'
  );
}

/** Full screen, then lock to landscape (Android browsers allow the lock only in full screen). */
async function goLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    await (screen.orientation as LockableOrientation).lock?.('landscape');
  } catch {
    // Not allowed here (iOS, desktop): the player turns the phone by hand.
  }
}

/**
 * Covers the game screens while a phone is held upright, and stops the clock meanwhile: there is
 * no portrait layout to play in.
 */
export function RotateGate() {
  const portrait = useMediaQuery(PHONE_PORTRAIT);
  const store = useGameStore();
  const t = useT();

  useEffect(() => {
    if (!portrait) return;
    store.holdForRotation();
    return () => store.releaseRotation();
  }, [portrait, store]);

  if (!portrait) return null;
  return (
    <div className={styles.gate} role="alertdialog" aria-modal="true" aria-label={t('game.rotate')}>
      <span className={styles.phone} aria-hidden="true">
        <Icon name="rotate" size={56} />
      </span>
      <p>{t('game.rotate')}</p>
      {canGoLandscape() && (
        <button type="button" onClick={() => void goLandscape()}>
          {t('game.rotateFullscreen')}
        </button>
      )}
    </div>
  );
}
