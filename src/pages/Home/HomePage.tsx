import { useNavigate } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { useGame } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import styles from './HomePage.module.css';

export function HomePage() {
  const { ready, game } = useGame();
  const navigate = useNavigate();
  const canContinue = ready && game !== null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{APP_CONFIG.title}</h1>
        <p className={styles.subtitle}>{APP_CONFIG.subtitle}</p>
      </header>

      <Panel label="Scenario · Earthquake" className={styles.stage}>
        <div className={styles.stageInner}>
          <p className={styles.brief}>
            A major earthquake strikes at dawn. You reach your underground shelter alone. Equip it
            with a limited budget, then keep yourself and the shelter alive for a full year.
          </p>
          <ul className={styles.points}>
            <li>Food, water, power and air are all limited — and connected.</li>
            <li>Equipment breaks, wears out and needs maintenance.</li>
            <li>Every decision has consequences, sometimes days later.</li>
          </ul>
        </div>
      </Panel>

      <div className={styles.actions}>
        {canContinue && (
          <Button onClick={() => void navigate(ROUTES.play)}>
            {game.status === 'running'
              ? `Continue · Day ${Math.floor(game.tick / 24) + 1}`
              : 'View last game'}
          </Button>
        )}
        <Button
          variant={canContinue ? 'ghost' : 'primary'}
          disabled={!ready}
          onClick={() => void navigate(ROUTES.prepare)}
        >
          New game
        </Button>
      </div>
    </div>
  );
}
