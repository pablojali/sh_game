import { useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { useGame } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import logo from '@/assets/logo.webp';
import { Button } from '@/components/common/Button';
import { Scene } from '@/components/story/Scene';
import styles from './HomePage.module.css';

export function HomePage() {
  const { ready, game } = useGame();
  const navigate = useNavigate();
  const canContinue = ready && game !== null && game.status === 'running';

  return (
    <div className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true">
        <Scene id="ruins" />
      </div>

      <header className={styles.header}>
        <h1 className={styles.title}>
          <img className={styles.logo} src={logo} alt={APP_CONFIG.title} />
        </h1>
        <p className={styles.subtitle}>{APP_CONFIG.subtitle}</p>
      </header>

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
