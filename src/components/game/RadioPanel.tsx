import { goOutsideBlocker, logTimestamp, radioWorks } from '@/engine';
import type { DayWindow, SimulationContent, SimulationState } from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Panel } from '@/components/common/Panel';
import { Icon } from '@/components/icons/Icon';
import styles from './panels.module.css';

function windowLabel(w: DayWindow, content: SimulationContent): string {
  const from = logTimestamp(w.fromDay * 24, content).date;
  const to = logTimestamp(w.toDay * 24, content).date;
  return from === to ? from : `${from} – ${to}`;
}

/** Radio receiver (messages from the search team and other survivors) and the way out. */
export function RadioPanel({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const store = useGameStore();
  const radio = game.shelter.equipment.radio;
  const day = Math.floor(game.tick / 24);
  const lastMessage = [...game.events].reverse().find((e) => e.category === 'radio');
  const sweep = game.radio.knownSweeps.find((w) => w.toDay >= day);
  const drop = game.radio.knownDrops.find((w) => w.toDay >= day);
  const blocker = goOutsideBlocker(game, content);
  const status = !radio.installed
    ? null
    : radio.failed || radio.condition <= 0
      ? { label: 'Broken', tone: 'danger' }
      : radioWorks(game)
        ? { label: `On air ${String(content.config.radio.broadcastHour)}:00`, tone: undefined }
        : { label: 'No power', tone: 'warn' };

  return (
    <Panel label="Radio" className={styles.panel}>
      {status ? (
        <>
          <div className={styles.tags}>
            <span className={styles.tag} data-tone={status.tone}>
              <Icon name="radio" size={12} /> {status.label}
            </span>
            {sweep && (
              <span className={styles.tag} data-tone={sweep.fromDay <= day ? 'good' : 'warn'}>
                Rescue {sweep.fromDay <= day ? 'here now' : windowLabel(sweep, content)}
              </span>
            )}
            {drop && (
              <span className={styles.tag} data-tone="good">
                Supply drop until {logTimestamp(drop.toDay * 24, content).date}
              </span>
            )}
          </div>
          {lastMessage ? (
            <blockquote className={styles.radioMessage}>
              <span>{logTimestamp(lastMessage.tick, content).date}</span> {lastMessage.message}
            </blockquote>
          ) : (
            <p className={styles.hint}>Static. Broadcasts come in every evening.</p>
          )}
        </>
      ) : (
        <p className={styles.hint}>No radio: you will not hear from the search team.</p>
      )}
      <button
        type="button"
        className={styles.outside}
        disabled={blocker !== null}
        title={blocker ?? 'A 10-hour trip into the ruins. Anything can happen.'}
        onClick={() => store.goOutside()}
      >
        <Icon name="hatch" size={16} />
        {game.expedition ? 'Outside…' : 'Go outside'}
      </button>
    </Panel>
  );
}
