import { useState } from 'react';
import {
  dropOnDay,
  goOutsideBlocker,
  lateDeparture,
  inLockdown,
  lockdownDays,
  logTimestamp,
  radioWorks,
  sweepOnDay,
} from '@/engine';
import type { DayWindow, SimulationContent, SimulationState } from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { Panel } from '@/components/common/Panel';
import { Icon } from '@/components/icons/Icon';
import { Button } from '@/components/common/Button';
import { StoryDialog } from '@/components/story/StoryDialog';
import styles from './panels.module.css';

function windowLabel(w: DayWindow, content: SimulationContent): string {
  const from = logTimestamp(w.fromDay * 24, content).date;
  const to = logTimestamp(w.toDay * 24, content).date;
  return from === to ? from : `${from} – ${to}`;
}

function tripWarning(game: SimulationState, content: SimulationContent): string {
  const day = Math.floor(game.tick / 24);
  const known = (list: DayWindow[]) => list.some((w) => day >= w.fromDay && day <= w.toDay);
  const hours = content.config.expedition.durationHours;
  const hints: string[] = [];
  if (sweepOnDay(game.seed, day, content) && known(game.radio.knownSweeps))
    hints.push('The radio said the rescue team is in your district today.');
  if (dropOnDay(game.seed, day, content) && known(game.radio.knownDrops))
    hints.push('Supplies were dropped nearby.');
  const late = lateDeparture(game.tick, content)
    ? `It is late: past ${String(content.config.expedition.latestDepartureHour)}:00 you will be out after dark, when the ruins are at their most dangerous. Getting hurt or killed is far more likely.`
    : null;
  return [
    ...(late ? [late] : []),
    `You will be out among the ruins for about ${String(hours)} hours, with no food or water from the shelter.`,
    ...hints,
    'You may come back with supplies, with nothing, or hurt. You may not come back at all.',
  ].join(' ');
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
  const [confirming, setConfirming] = useState(false);
  const radio = game.shelter.equipment.radio;
  const day = Math.floor(game.tick / 24);
  const lastMessage = [...game.events].reverse().find((e) => e.category === 'radio');
  const sweep = game.radio.knownSweeps.find((w) => w.toDay >= day);
  const drop = game.radio.knownDrops.find((w) => w.toDay >= day);
  const blocker = goOutsideBlocker(game, content);
  const status = !radio.installed
    ? null
    : radioWorks(game)
      ? { label: `On air ${String(content.config.radio.broadcastHour)}:00`, tone: undefined }
      : { label: 'Broken', tone: 'danger' };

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
        onClick={() => setConfirming(true)}
      >
        <Icon name="hatch" size={16} />
        {game.expedition
          ? 'Outside…'
          : inLockdown(game.tick, content)
            ? `Sealed until day ${String(lockdownDays(content) + 1)}`
            : 'Go outside'}
      </button>
      {confirming && (
        <StoryDialog
          scene="outside"
          kicker={`Day ${String(day + 1)}`}
          title={lateDeparture(game.tick, content) ? 'Go out this late?' : 'Open the hatch?'}
          text={tripWarning(game, content)}
          actions={
            <>
              <Button variant="ghost" data-autofocus onClick={() => setConfirming(false)}>
                Stay inside
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  store.goOutside();
                }}
              >
                {lateDeparture(game.tick, content) ? 'Go anyway' : 'Go outside'}
              </Button>
            </>
          }
        />
      )}
    </Panel>
  );
}
