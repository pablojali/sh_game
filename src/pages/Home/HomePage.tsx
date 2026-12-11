import { useNavigate } from 'react-router';
import { useGame } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import badge from '@/assets/badge.webp';
import { Button } from '@/components/common/Button';
import { LanguagePicker } from '@/components/common/LanguagePicker';
import { Panel } from '@/components/common/Panel';
import { PastJournals } from '@/components/journal/JournalArchive';
import { useT } from '@/i18n/useT';
import styles from './HomePage.module.css';

export function HomePage() {
  const { ready, storageBlocked, game } = useGame();
  const navigate = useNavigate();
  const t = useT();
  const canContinue = ready && game !== null && game.status === 'running';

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
        <div className={styles.stageInner}>
          <span className={styles.stageStatus}>{t('home.stageStatus')}</span>
          <span className={styles.stageHint}>{t('home.stageHint')}</span>
        </div>
      </Panel>

      {storageBlocked && (
        <p className={styles.notice} role="status">
          {t('home.olderTab')}
        </p>
      )}

      <div className={styles.actions}>
        {/* Wait for the saved games, so a new game never hides one still loading. */}
        <Button disabled={!ready} onClick={() => void navigate(ROUTES.newGame)}>
          {t('home.newGame')}
        </Button>
        {canContinue && (
          <Button variant="ghost" onClick={() => void navigate(ROUTES.play)}>
            {t('home.continueDay', { day: Math.floor(game.tick / 24) + 1 })}
          </Button>
        )}
      </div>

      {ready && <PastJournals />}
    </div>
  );
}
