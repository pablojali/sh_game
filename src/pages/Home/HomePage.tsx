import { useState } from 'react';
import { useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { useGame } from '@/app/game/gameContext';
import { AppUpdateButton } from '@/app/native/AppUpdateButton';
import { ROUTES } from '@/app/routes/paths';
import badge from '@/assets/badge.webp';
import { Button } from '@/components/common/Button';
import { LanguagePicker } from '@/components/common/LanguagePicker';
import { Panel } from '@/components/common/Panel';
import { PastJournals } from '@/components/journal/JournalArchive';
import { DisasterCards } from '@/pages/NewGame/DisasterCards';
import { useT } from '@/i18n/useT';
import styles from './HomePage.module.css';

/** In the Android app itself the download link would make no sense. */
const nativeApp = typeof window !== 'undefined' && 'Capacitor' in window;

export function HomePage() {
  const { ready, storageBlocked, game } = useGame();
  const navigate = useNavigate();
  const t = useT();
  const canContinue = ready && game !== null && game.status === 'running';
  // No game going on: the disasters are right here, and a new game starts from the one picked.
  const [disaster, setDisaster] = useState<string | null>(null);
  const startNewGame = () =>
    void navigate(
      disaster ? `${ROUTES.newGame}?scenario=${disaster}&step=survivor` : ROUTES.newGame,
    );

  return (
    <div className={styles.page}>
      <LanguagePicker className={styles.language} />
      <header className={styles.header}>
        <div className={styles.brand}>
          <img className={styles.badge} src={badge} alt="" />
          <h1 className={styles.title}>{t('app.title')}</h1>
        </div>
        <p className={styles.subtitle}>{t('app.subtitle')}</p>
      </header>

      <Panel label={t('home.stage')} className={styles.stage} aria-label={t('home.stageLabel')}>
        {canContinue || !ready ? (
          <div className={styles.stageInner}>
            <span className={styles.stageStatus}>{t('home.stageStatus')}</span>
            <span className={styles.stageHint}>{t('home.stageHint')}</span>
          </div>
        ) : (
          <DisasterCards selected={disaster} onSelect={setDisaster} className={styles.stageCards} />
        )}
      </Panel>

      {storageBlocked && (
        <p className={styles.notice} role="status">
          {t('home.olderTab')}
        </p>
      )}

      <div className={styles.actions}>
        {/* Wait for the saved games, so a new game never hides one still loading. */}
        <Button disabled={!ready} onClick={startNewGame}>
          {t('home.newGame')}
        </Button>
        {canContinue && (
          <Button variant="ghost" onClick={() => void navigate(ROUTES.play)}>
            {t('home.continueDay', { day: Math.floor(game.tick / 24) + 1 })}
          </Button>
        )}
        <AppUpdateButton />
        {!nativeApp && (
          <a className={styles.download} href={APP_CONFIG.androidApk} download>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M3 13h10" />
            </svg>
            {t('home.downloadAndroid')}
          </a>
        )}
      </div>

      {ready && <PastJournals />}
    </div>
  );
}
