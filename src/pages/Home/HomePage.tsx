import { useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { useGame } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import badge from '@/assets/badge.webp';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import styles from './HomePage.module.css';

export function HomePage() {
  const { ready, game } = useGame();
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

      <div className={styles.actions}>
        <Button onClick={() => void navigate(ROUTES.newGame)}>New Game</Button>
        {canContinue && (
          <Button variant="ghost" onClick={() => void navigate(ROUTES.play)}>
            Continue · Day {Math.floor(game.tick / 24) + 1}
          </Button>
        )}
      </div>
    </div>
  );
}
