import { useState, useSyncExternalStore } from 'react';
import { radioVoice } from '@/audio/radioVoice';
import { getLocale } from '@/i18n/i18n';
import {
  commsOf,
  defaultPlan,
  dropOnDay,
  goOutsideBlocker,
  lateDeparture,
  inLockdown,
  lockdownDays,
  logTimestamp,
  radioWorks,
  sweepOnDay,
  transmitBlocker,
} from '@/engine';
import type {
  DayWindow,
  SimulationContent,
  SimulationState,
  TripPlan,
} from '@/types/simulation.types';
import { TripPlanner } from '@/components/trip/TripPlanner';
import { RadioDialog } from '@/components/radio/RadioDialog';
import { COMM_STATUS, recordStatus } from '@/components/radio/radioHistory';
import { useGameStore } from '@/app/game/gameContext';
import { Panel } from '@/components/common/Panel';
import { Icon } from '@/components/icons/Icon';
import { Button } from '@/components/common/Button';
import { StoryDialog } from '@/components/story/StoryDialog';
import { t as translate } from '@/i18n/i18n';
import { useT } from '@/i18n/useT';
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
    hints.push(translate('radio.sweepToday'));
  if (dropOnDay(game.seed, day, content) && known(game.radio.knownDrops))
    hints.push(translate('radio.dropNearby'));
  const late = lateDeparture(game.tick, content, plan.hours)
    ? translate('radio.late', { hour: content.config.expedition.returnByHour })
    : null;
  const sealed = inLockdown(game.tick, content)
    ? translate('radio.sealed', { day: lockdownDays(content) + 1 })
    : null;
  return [
    ...(sealed ? [sealed] : []),
    ...(late ? [late] : []),
    translate('radio.fullHours', { hours: plan.hours }),
    ...hints,
    translate('radio.risks'),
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
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [transmitting, setTransmitting] = useState(false);
  // The radio read aloud (a device setting, not part of the game).
  useSyncExternalStore(radioVoice.subscribe, radioVoice.getSnapshot, () => '');
  const voice = radioVoice.supported && radioVoice.hasVoice(getLocale());
  const [plan, setPlan] = useState<TripPlan>(() => defaultPlan(content));
  const radio = game.shelter.equipment.radio;
  const day = Math.floor(game.tick / 24);
  // The last thing heard (the player's own calls are in the transmitter's log).
  const lastMessage = [...game.events]
    .reverse()
    .find((e) => e.category === 'radio' && e.radio !== 'outgoing');
  const lastCall = commsOf(game).records.at(-1);
  const cannotTransmit = transmitBlocker(game, content);
  const sweep = game.radio.knownSweeps.find((w) => w.toDay >= day);
  const drop = game.radio.knownDrops.find((w) => w.toDay >= day);
  const blocker = goOutsideBlocker(game, content);
  const late = lateDeparture(game.tick, content, plan.hours);
  const status = !radio.installed
    ? null
    : radioWorks(game)
      ? { label: t('radio.onAir', { hour: content.config.radio.broadcastHour }), tone: undefined }
      : { label: t('radio.broken'), tone: 'danger' };

  return (
    <Panel label={t('radio.title')} className={styles.panel}>
      {status ? (
        <>
          <div className={styles.tags}>
            <span className={styles.tag} data-tone={status.tone}>
              <Icon name="radio" size={12} /> {status.label}
            </span>
            {sweep && (
              <span className={styles.tag} data-tone={sweep.fromDay <= day ? 'good' : 'warn'}>
                {sweep.fromDay <= day
                  ? t('radio.rescueNow')
                  : t('radio.rescueWhen', { when: windowLabel(sweep, content) })}
              </span>
            )}
            {drop && (
              <span className={styles.tag} data-tone="good">
                {t('radio.dropUntil', { date: logTimestamp(drop.toDay * 24, content).date })}
              </span>
            )}
            {radioVoice.supported && (
              <button
                type="button"
                className={styles.voice}
                aria-pressed={voice && radioVoice.enabled}
                disabled={!voice}
                title={voice ? t('comms.voiceHint') : t('comms.voiceUnavailable')}
                onClick={() => radioVoice.setEnabled(!radioVoice.enabled)}
              >
                {voice && radioVoice.enabled ? t('comms.voiceOn') : t('comms.voiceOff')}
              </button>
            )}
          </div>
          {lastMessage ? (
            <blockquote className={styles.radioMessage}>
              <span>{logTimestamp(lastMessage.tick, content).date}</span> {lastMessage.message}
            </blockquote>
          ) : (
            <p className={styles.hint}>{t('radio.static')}</p>
          )}
          <button
            type="button"
            className={styles.outside}
            disabled={cannotTransmit !== null}
            title={cannotTransmit ?? t('comms.title')}
            onClick={() => setTransmitting(true)}
          >
            <Icon name="radio" size={16} />
            {t('comms.transmit')}
          </button>
          {lastCall && (
            <p className={styles.hint}>
              {t('comms.last', { status: t(COMM_STATUS[recordStatus(lastCall)]) })}
            </p>
          )}
        </>
      ) : (
        <p className={styles.hint}>{t('radio.noRadio')}</p>
      )}
      <button
        type="button"
        className={styles.outside}
        disabled={blocker !== null}
        title={blocker ?? t('radio.tripHint')}
        onClick={() => setConfirming(true)}
      >
        <Icon name="hatch" size={16} />
        {game.expedition ? t('radio.outsideNow') : t('radio.goOutside')}
      </button>
      {/* Said in words too: a tooltip never shows on a phone. */}
      {blocker !== null && !game.expedition && <p className={styles.hint}>{blocker}</p>}
      {blocker === null && inLockdown(game.tick, content) && (
        <p className={styles.hint}>{t('radio.lockdownHint', { day: lockdownDays(content) + 1 })}</p>
      )}
      {transmitting && (
        <RadioDialog game={game} content={content} onClose={() => setTransmitting(false)} />
      )}
      {confirming && (
        <StoryDialog
          scene="outside"
          kicker={t('common.day', { day: day + 1 })}
          title={late ? t('radio.lateTitle') : t('radio.openTitle')}
          text={tripWarning(game, content, plan)}
          actions={
            <>
              <Button variant="ghost" data-autofocus onClick={() => setConfirming(false)}>
                {t('radio.stayInside')}
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  store.goOutside(plan);
                }}
              >
                {late ? t('radio.goAnyway') : t('radio.goFor', { hours: plan.hours })}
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
