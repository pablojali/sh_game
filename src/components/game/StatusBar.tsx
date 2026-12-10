import { clockView, type PlaybackSpeed } from '@/engine';
import type { GameSnapshot } from '@/app/game/GameStore';
import { useGameStore } from '@/app/game/gameContext';
import { Icon } from '@/components/icons/Icon';
import styles from './StatusBar.module.css';

const tri = (x: number) => `M${x} 3 L${x + 7} 8 L${x} 13 Z`;

function SpeedIcon({ speed }: { speed: PlaybackSpeed }) {
  const paths = speed === 'paused' ? ['M4 3h3v10H4z', 'M9 3h3v10H9z'] : [tri(5)];
  return (
    <svg viewBox="-2 0 20 16" width="18" height="14" aria-hidden="true" fill="currentColor">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const SPEEDS: { speed: PlaybackSpeed; title: string }[] = [
  { speed: 'paused', title: 'Pause' },
  { speed: 'normal', title: 'Play' },
];

export function StatusBar({ snapshot }: { snapshot: GameSnapshot }) {
  const store = useGameStore();
  const game = snapshot.game;
  if (!game) return null;
  const clock = clockView(game, store.content);
  const running = game.status === 'running';
  const pages = game.journal?.entries.length ?? 0;

  return (
    <header className={styles.bar}>
      <div className={styles.time}>
        <span className={styles.day}>
          Day <strong>{clock.dayNumber}</strong>
          <span className={styles.of}> / {store.content.scenario.durationDays}</span>
        </span>
        <span className={styles.date}>
          {clock.dateLabel} · {clock.timeLabel}
        </span>
      </div>

      <div className={styles.progress} aria-label="Survival progress">
        <div className={styles.track}>
          <div style={{ width: `${clock.progress * 100}%` }} />
        </div>
        <span>{(clock.progress * 100).toFixed(1)}%</span>
      </div>

      <div className={styles.controls} role="toolbar" aria-label="Time controls">
        {SPEEDS.map(({ speed, title }) => (
          <button
            key={speed}
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={snapshot.playback.speed === speed}
            disabled={!running}
            onClick={() => store.setSpeed(speed)}
          >
            <SpeedIcon speed={speed} />
          </button>
        ))}
        <button
          type="button"
          disabled={!running}
          onClick={() => store.stepHour()}
          title="Advance one hour"
        >
          +1h
        </button>
        <button
          type="button"
          disabled={!running}
          onClick={() => store.stepDay()}
          title="Advance to next day"
        >
          +1d
        </button>
        <button
          type="button"
          className={styles.journal}
          onClick={() => store.openJournal()}
          title="Personal journal (time stops while it is open)"
          aria-label={`Personal journal, ${String(pages)} page${pages === 1 ? '' : 's'}`}
        >
          <Icon name="book" size={18} />
          <span>{pages}</span>
        </button>
      </div>
      {snapshot.pauseReason && <p className={styles.notice}>{snapshot.pauseReason}</p>}
    </header>
  );
}
