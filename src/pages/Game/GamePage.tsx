import { Navigate, useNavigate } from 'react-router';
import { useGame, useGameStore } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { DecisionPanel } from '@/components/game/DecisionPanel';
import { EventLog } from '@/components/game/EventLog';
import { HumanPanel } from '@/components/game/HumanPanel';
import { ResourcePanel } from '@/components/game/ResourcePanel';
import { ShelterPanel } from '@/components/game/ShelterPanel';
import { StatusBar } from '@/components/game/StatusBar';
import styles from './GamePage.module.css';

export function GamePage() {
  const snapshot = useGame();
  const store = useGameStore();
  const navigate = useNavigate();
  const { game } = snapshot;

  if (!snapshot.ready) return <p className={styles.loading}>Loading shelter…</p>;
  if (!game) return <Navigate to={ROUTES.home} replace />;

  const content = store.content;
  const over = game.status !== 'running';
  const lastDay = Math.ceil(game.tick / 24);

  const newGame = async () => {
    await store.abandonGame();
    void navigate(ROUTES.prepare);
  };

  return (
    <div className={styles.page}>
      <StatusBar snapshot={snapshot} />

      {over && (
        <section className={styles.over} data-outcome={game.status} aria-live="assertive">
          <h2>{game.status === 'survived' ? 'You survived' : 'You did not survive'}</h2>
          <p>
            {game.status === 'survived'
              ? `${content.scenario.durationDays} days underground. The hatch opens.`
              : `Died on day ${lastDay} from ${game.human.causeOfDeath ?? 'deteriorating health'}.`}
          </p>
          <p className={styles.meta}>Seed {game.seed}</p>
          <Button onClick={() => void newGame()}>New game</Button>
        </section>
      )}

      {/* Columns on desktop; on mobile the columns dissolve and `order` sets the reading order. */}
      <div className={styles.grid}>
        <div className={styles.col}>
          <div className={styles.human}>
            <HumanPanel human={game.human} />
          </div>
          <div className={styles.resources}>
            <ResourcePanel game={game} content={content} />
          </div>
        </div>
        <div className={styles.col}>
          <div className={styles.shelter}>
            <ShelterPanel game={game} content={content} />
          </div>
        </div>
        <div className={styles.col}>
          <div className={styles.decisions}>
            <DecisionPanel game={game} content={content} />
          </div>
          <div className={styles.log}>
            <EventLog events={game.events} content={content} />
          </div>
        </div>
      </div>

      <footer className={styles.footer}>
        <span>Seed {game.seed}</span>
        <span>
          {snapshot.saveError
            ? snapshot.saveError
            : snapshot.lastSavedTick !== null
              ? `Saved · day ${Math.floor(snapshot.lastSavedTick / 24) + 1}`
              : 'Not saved yet'}
        </span>
        <Button variant="ghost" onClick={() => void store.save()}>
          Save now
        </Button>
        {!over && (
          <Button variant="ghost" onClick={() => void newGame()}>
            Abandon game
          </Button>
        )}
      </footer>
    </div>
  );
}
