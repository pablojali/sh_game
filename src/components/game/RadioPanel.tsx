import { useState } from 'react';
import {
  defaultPlan,
  dropOnDay,
  goOutsideBlocker,
  lateDeparture,
  inLockdown,
  lockdownDays,
  logTimestamp,
  radioWorks,
  sweepOnDay,
  tripSuppliesShort,
} from '@/engine';
import type {
  DayWindow,
  SimulationContent,
  SimulationState,
  TripPlan,
} from '@/types/simulation.types';
import { TripPlanner } from '@/components/trip/TripPlanner';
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

function tripWarning(game: SimulationState, content: SimulationContent, plan: TripPlan): string {
  const day = Math.floor(game.tick / 24);
  const known = (list: DayWindow[]) => list.some((w) => day >= w.fromDay && day <= w.toDay);
  const hints: string[] = [];
  if (sweepOnDay(game.seed, day, content) && known(game.radio.knownSweeps))
    hints.push('The radio said the rescue team is in your district today.');
  if (dropOnDay(game.seed, day, content) && known(game.radio.knownDrops))
    hints.push('Supplies were dropped nearby.');
  const late = lateDeparture(game.tick, content, plan.hours)
    ? `It is late: back after ${String(content.config.expedition.returnByHour)}:00 you will be out after dark, when the ruins are at their most dangerous. Getting hurt or killed is far more likely.`
    : null;
  const sealed = inLockdown(game.tick, content)
    ? `The hatch should stay sealed until day ${String(lockdownDays(content) + 1)}: the ruins are still collapsing. Going out now, you will come back badly hurt at best, if you come back at all.`
    : null;
  return [
    ...(sealed ? [sealed] : []),
    ...(late ? [late] : []),
    `Once the hatch closes, the trip runs its full ${String(plan.hours)} hours: there is no coming back early.`,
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
  const [plan, setPlan] = useState<TripPlan>(() => defaultPlan(content));
  const radio = game.shelter.equipment.radio;
  const day = Math.floor(game.tick / 24);
  const lastMessage = [...game.events].reverse().find((e) => e.category === 'radio');
  const sweep = game.radio.knownSweeps.find((w) => w.toDay >= day);
  const drop = game.radio.knownDrops.find((w) => w.toDay >= day);
  const blocker = goOutsideBlocker(game, content);
  // Short of supplies: no reason to stay in, but worth saying out loud.
  const short = blocker === null && !game.expedition ? tripSuppliesShort(game, content) : null;
  const late = lateDeparture(game.tick, content, plan.hours);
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
        title={blocker ?? 'A trip into the ruins: 2, 4 or 6 hours. Anything can happen.'}
        onClick={() => setConfirming(true)}
      >
        <Icon name="hatch" size={16} />
        {game.expedition ? 'Outside…' : 'Go outside'}
      </button>
      {/* Said in words too: a tooltip never shows on a phone. */}
      {blocker !== null && !game.expedition && <p className={styles.hint}>{blocker}</p>}
      {blocker === null && inLockdown(game.tick, content) && (
        <p className={styles.hint}>
          Lockdown until day {String(lockdownDays(content) + 1)}: going out now means a severe
          injury or death.
        </p>
      )}
      {short && <p className={styles.hint}>{short}</p>}
      {confirming && (
        <StoryDialog
          scene="outside"
          kicker={`Day ${String(day + 1)}`}
          title={late ? 'Go out this late?' : 'Open the hatch?'}
          text={tripWarning(game, content, plan)}
          actions={
            <>
              <Button variant="ghost" data-autofocus onClick={() => setConfirming(false)}>
                Stay inside
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  store.goOutside(plan);
                }}
              >
                {late ? 'Go anyway' : `Go for ${String(plan.hours)} h`}
              </Button>
            </>
          }
        >
          <TripPlanner game={game} content={content} plan={plan} onChange={setPlan} />
        </StoryDialog>
      )}
    </Panel>
  );
}
