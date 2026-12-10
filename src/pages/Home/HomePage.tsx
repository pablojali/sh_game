import { useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { useGame } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import badge from '@/assets/badge.webp';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import { PastJournals } from '@/components/journal/JournalArchive';
import styles from './HomePage.module.css';

export function HomePage() {
  const { ready, storageBlocked, game } = useGame();
  const navigate = useNavigate();
  const canContinue = ready && game !== null && game.status === 'running';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img className={styles.badge} src={badge} alt="" />
          <h1 className={styles.title}>{APP_CONFIG.title}</h1>
        </div>
        <p className={styles.subtitle}>{APP_CONFIG.subtitle}</p>
      </header>

      <Panel
        label="Shelter view"
        className={styles.stage}
        aria-label="Game environment placeholder"
      >
        <div className={styles.stageInner}>
          <span className={styles.stageStatus}>Environment offline</span>
          <span className={styles.stageHint}>The shelter view will appear here.</span>
        </div>
      </Panel>

      {storageBlocked && (
        <p className={styles.notice} role="status">
          The game is open in another tab with an older version. Close that tab to load your saved
          games.
        </p>
      )}

      <div className={styles.actions}>
        {/* Wait for the saved games, so a new game never hides one still loading. */}
        <Button disabled={!ready} onClick={() => void navigate(ROUTES.newGame)}>
          New Game
        </Button>
        {canContinue && (
          <Button variant="ghost" onClick={() => void navigate(ROUTES.play)}>
            Continue · Day {Math.floor(game.tick / 24) + 1}
          </Button>
        )}
      </div>

      {ready && <PastJournals />}
    </div>
  );
}
