import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { radioVoice } from '@/audio/radioVoice';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import {
  airConditions,
  commsOf,
  listening,
  logTimestamp,
  messageKey,
  replyable,
  REPLY_KEYS,
  transmitBlocker,
  type ListeningPhase,
  type SignalQuality,
  type TransmitRequest,
} from '@/engine';
import { getLocale, t } from '@/i18n/i18n';
import type {
  CommAction,
  CommResult,
  DayWindow,
  Gender,
  SimulationContent,
  SimulationState,
} from '@/types/simulation.types';
import { COMM_STATUS, RECEPTION, radioHistory, recordStatus } from './radioHistory';
import styles from './RadioDialog.module.css';
import manListening from '@/assets/radio/man-listening.mp4';
import womanListening from '@/assets/radio/woman-listening.mp4';

function windowLabel(w: DayWindow, content: SimulationContent): string {
  const from = logTimestamp(w.fromDay * 24, content).date;
  const to = logTimestamp(w.toDay * 24, content).date;
  return from === to ? from : `${from} – ${to}`;
}

const SIGNAL: Record<SignalQuality, string> = {
  clear: 'comms.qualityClear',
  weak: 'comms.qualityWeak',
  veryWeak: 'comms.qualityVeryWeak',
  interference: 'comms.qualityInterference',
  lost: 'comms.qualityLost',
};

const LISTENING: Record<ListeningPhase, string> = {
  lockdown: 'comms.listenLockdown',
  crowded: 'comms.listenCrowded',
  open: 'comms.listenOpen',
  sweepSoon: 'comms.listenSweepSoon',
  sweepNow: 'comms.listenSweepNow',
};

const ACTIONS: { action: CommAction; label: string; hint: string }[] = [
  { action: 'sos', label: 'comms.sos', hint: 'comms.sosHint' },
  { action: 'location', label: 'comms.location', hint: 'comms.locationHint' },
  { action: 'survivors', label: 'comms.survivors', hint: 'comms.survivorsHint' },
  { action: 'scan', label: 'comms.scan', hint: 'comms.scanHint' },
];

/** Tone of a status: good news, still open, or nothing came of it. */
const STATUS_TONE: Record<CommResult, 'good' | 'warn' | 'muted'> = {
  answered: 'good',
  found: 'good',
  awaiting: 'warn',
  detected: 'muted',
  lost: 'muted',
  nothing: 'muted',
  partial: 'warn',
  garbled: 'muted',
};

/** The survivor listening at the radio, by gender (null: no clip yet, an empty frame). */
const LISTENER: Record<Gender, string | null> = { male: manListening, female: womanListening };

/**
 * The radio transmitter: predefined calls (SOS, position, survivors, scanning the band) and
 * answers to the message just heard. Time stands still while it is open.
 */
export function RadioDialog({
  game,
  content,
  onClose,
}: {
  game: SimulationState;
  content: SimulationContent;
  onClose: () => void;
}) {
  const store = useGameStore();
  const [draft, setDraft] = useState<TransmitRequest | null>(null);
  const [sentFrom, setSentFrom] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    store.holdForRadio();
    return () => store.releaseRadio();
  }, [store]);

  useEffect(() => {
    cardRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const comms = commsOf(game);
  const signal = airConditions(game, content);
  const ears = listening(game, content);
  const blocked = transmitBlocker(game, content);
  const incoming = blocked ? null : replyable(game, content);
  const result = sentFrom === null ? [] : game.events.filter((e) => e.seq >= sentFrom);
  const history = radioHistory(game);
  // What the broadcasts announced: the rescue sweep and the supply drop.
  const day = Math.floor(game.tick / 24);
  const sweep = game.radio.knownSweeps.find((w) => w.toDay >= day);
  const drop = game.radio.knownDrops.find((w) => w.toDay >= day);
  // The radio read aloud (a device setting, not part of the game).
  useSyncExternalStore(radioVoice.subscribe, radioVoice.getSnapshot, () => '');
  const voice = radioVoice.supported && radioVoice.hasVoice(getLocale());
  const listener = LISTENER[game.character?.gender ?? 'male'];

  const send = (req: TransmitRequest) => {
    setSentFrom(game.nextEventSeq);
    setDraft(null);
    store.transmit(req);
  };

  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        ref={cardRef}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="radio-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <h2 id="radio-title">
            <Icon name="radio" size={16} /> {t('comms.title')}
          </h2>
          <div className={styles.tags}>
            <span
              className={styles.tag}
              data-tone={
                signal.quality === 'clear' ? 'good' : signal.quality === 'lost' ? 'danger' : 'warn'
              }
            >
              <Bars quality={signal.quality} /> {t(SIGNAL[signal.quality])}
            </span>
            {!signal.powered && <span className={styles.tag}>{t('comms.crankOnly')}</span>}
            <span className={styles.tag} data-tone={ears.phase === 'sweepNow' ? 'good' : undefined}>
              {t(LISTENING[ears.phase])}
            </span>
            {comms.located && (
              <span className={styles.tag} data-tone="good">
                {t('comms.located')}
              </span>
            )}
            {comms.sosHeard > 0 && (
              <span className={styles.tag}>{t('comms.sosHeard', { n: comms.sosHeard })}</span>
            )}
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
                className={styles.tag}
                data-tone={voice && radioVoice.enabled ? 'good' : undefined}
                aria-pressed={voice && radioVoice.enabled}
                disabled={!voice}
                title={voice ? t('comms.voiceHint') : t('comms.voiceUnavailable')}
                onClick={() => radioVoice.setEnabled(!radioVoice.enabled)}
              >
                {voice && radioVoice.enabled ? t('comms.voiceOn') : t('comms.voiceOff')}
              </button>
            )}
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label={t('comms.close')}
            title={t('comms.close')}
          >
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className={styles.body}>
          <section className={styles.console}>
            {blocked && <p className={styles.blocked}>{blocked}</p>}

            {incoming && !draft && (
              <div className={styles.incoming}>
                <h3>
                  {t('comms.incoming')}
                  {incoming.entry.reception && incoming.entry.reception !== 'clear' && (
                    <span className={styles.rx} data-reception={incoming.entry.reception}>
                      {t(RECEPTION[incoming.entry.reception])}
                    </span>
                  )}
                </h3>
                <blockquote data-reception={incoming.entry.reception}>
                  <span>{logTimestamp(incoming.entry.tick, content).time}</span>{' '}
                  {incoming.entry.message}
                </blockquote>
                {/* Something is missing: the player may answer anyway, scan again or wait. */}
                {incoming.entry.reception && incoming.entry.reception !== 'clear' && (
                  <p className={styles.missing}>{t('comms.rxMissing')}</p>
                )}
                <p className={styles.prompt}>{t('comms.replyPrompt')}</p>
                <div className={styles.replies}>
                  {incoming.replies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      className={styles.reply}
                      onClick={() =>
                        setDraft({ action: 'reply', reply, replyTo: incoming.entry.seq })
                      }
                    >
                      {t(REPLY_KEYS[reply])}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {draft ? (
              <div className={styles.compose}>
                <h3>{t('comms.message')}</h3>
                <p className={styles.words}>{t(messageKey(draft))}</p>
                <div className={styles.composeActions}>
                  <Button variant="ghost" onClick={() => setDraft(null)}>
                    {t('comms.back')}
                  </Button>
                  <Button
                    data-autofocus
                    disabled={
                      transmitBlocker(
                        game,
                        content,
                        draft.action === 'reply' ? undefined : draft.action,
                      ) !== null
                    }
                    onClick={() => send(draft)}
                  >
                    <Icon name="radio" size={14} /> {t('comms.send')}
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <h3>{t('comms.calls')}</h3>
                <div className={styles.actions}>
                  {ACTIONS.map(({ action, label, hint }) => {
                    const why = transmitBlocker(game, content, action);
                    return (
                      <button
                        key={action}
                        type="button"
                        className={styles.action}
                        disabled={why !== null}
                        title={why ?? t(hint)}
                        onClick={() =>
                          action === 'scan' ? send({ action }) : setDraft({ action })
                        }
                      >
                        <strong>{t(label)}</strong>
                        {/* Why it cannot be sent, in words: a tooltip never shows on a phone. */}
                        <span>{why && !blocked ? why : t(hint)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {result.length > 0 && !draft && (
              <div className={styles.result} aria-live="polite">
                {result.map((e) => (
                  <p key={e.seq} data-received={e.radio !== 'outgoing' || undefined}>
                    {e.message}
                  </p>
                ))}
              </div>
            )}
          </section>

          {/* The survivor at the radio (a vertical clip, forth and back so it loops smoothly). */}
          {/* Without a clip (the woman's is still to come) the frame stays, with the radio drawn. */}
          <div className={styles.listener} data-empty={listener ? undefined : 'yes'}>
            {listener ? (
              <video src={listener} autoPlay loop muted playsInline aria-hidden="true" />
            ) : (
              <Icon name="radio" size={56} />
            )}
          </div>
          <section className={styles.history}>
            <h3>{t('comms.history')}</h3>
            {history.length === 0 ? (
              <p className={styles.empty}>{t('comms.historyEmpty')}</p>
            ) : (
              <ol>
                {history.map(({ entry, sent, record }) => (
                  <li key={entry.seq} data-sent={sent || undefined}>
                    <div className={styles.meta}>
                      <span>{sent ? t('comms.sent') : t('comms.received')}</span>
                      <span>
                        {logTimestamp(entry.tick, content).date}{' '}
                        {logTimestamp(entry.tick, content).time}
                      </span>
                      {record && (
                        <span
                          className={styles.status}
                          data-tone={STATUS_TONE[recordStatus(record)]}
                        >
                          {t(COMM_STATUS[recordStatus(record)])}
                        </span>
                      )}
                      {!sent && entry.reception && entry.reception !== 'clear' && (
                        <span className={styles.rx} data-reception={entry.reception}>
                          {t(RECEPTION[entry.reception])}
                        </span>
                      )}
                    </div>
                    <p data-reception={sent ? undefined : entry.reception}>
                      {sent && record ? t(messageKey(record)) : entry.message}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** Signal quality as four bars. */
function Bars({ quality }: { quality: SignalQuality }) {
  const lit = { clear: 4, weak: 3, interference: 2, veryWeak: 1, lost: 0 }[quality];
  return (
    <svg viewBox="0 0 16 12" width="14" height="11" aria-hidden="true" className={styles.bars}>
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={i * 4}
          y={9 - i * 3}
          width="3"
          height={3 + i * 3}
          data-lit={i < lit || undefined}
        />
      ))}
    </svg>
  );
}
