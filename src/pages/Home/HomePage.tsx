import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { syncLabel } from '@/app/cloud/syncLabel';
import { useGame } from '@/app/game/gameContext';
import { AppUpdateButton } from '@/app/native/AppUpdateButton';
import { useOnline, useSync } from '@/app/player/playerContext';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { LanguagePicker } from '@/components/common/LanguagePicker';
import { FeedbackDialog } from '@/components/feedback/FeedbackDialog';
import { TitleScreen } from '@/components/layout/TitleScreen';
import { useT } from '@/i18n/useT';
import styles from './HomePage.module.css';

/** In the Android app itself the download link would make no sense. */
const nativeApp = typeof window !== 'undefined' && 'Capacitor' in window;

/**
 * The home screen: the title screen the game loaded on (the city and the logo stay), with the
 * menu under the logo, the language in the corner, and the version, saves and feedback below.
 */
export function HomePage() {
  const { ready, storageBlocked, game } = useGame();
  const navigate = useNavigate();
  const t = useT();
  const status = syncLabel(useOnline(), useSync());
  const [feedback, setFeedback] = useState(false);
  const canContinue = ready && game !== null && game.status === 'running';

  return (
    <>
      <TitleScreen
        top={<LanguagePicker />}
        footer={
          <>
            <span>v{APP_CONFIG.version}</span>
            <span aria-hidden="true">·</span>
            <Link to={ROUTES.account} className={styles.link}>
              {t('game.savesAccount')}
            </Link>
            <span className={styles.sync} data-tone={status.tone} title={status.text}>
              ● {status.text}
            </span>
            <span aria-hidden="true">·</span>
            <button type="button" className={styles.link} onClick={() => setFeedback(true)}>
              {t('feedback.button')}
            </button>
            {!nativeApp && (
              <>
                <span aria-hidden="true">·</span>
                <a className={styles.link} href={APP_CONFIG.androidApk} download>
                  {t('home.downloadAndroid')}
                </a>
              </>
            )}
            {__STUDIO__ && (
              <>
                <span aria-hidden="true">·</span>
                <Link to={ROUTES.studio} className={styles.link}>
                  Studio
                </Link>
              </>
            )}
          </>
        }
      >
        <div className={styles.menu}>
          {canContinue && (
            <Button onClick={() => void navigate(ROUTES.play)}>
              {t('home.continueDay', { day: Math.floor(game.tick / 24) + 1 })}
            </Button>
          )}
          {/* Wait for the saved games, so a new game never hides one still loading. */}
          <Button
            variant={canContinue ? 'ghost' : 'primary'}
            disabled={!ready}
            onClick={() => void navigate(ROUTES.newGame)}
          >
            {t('home.newGame')}
          </Button>
          <AppUpdateButton />
        </div>
        {storageBlocked && (
          <p className={styles.notice} role="status">
            {t('home.olderTab')}
          </p>
        )}
      </TitleScreen>
      {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
    </>
  );
}
