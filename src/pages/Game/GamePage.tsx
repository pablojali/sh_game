import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { accountPitch, syncLabel } from '@/app/cloud/syncLabel';
import { useOnline, useSync } from '@/app/player/playerContext';
import { useGame, useGameStore } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import { PHONE_LANDSCAPE, useMediaQuery } from '@/app/useMediaQuery';
import { Button } from '@/components/common/Button';
import { DecisionPanel } from '@/components/game/DecisionPanel';
import { EventLog } from '@/components/game/EventLog';
import { HumanPanel } from '@/components/game/HumanPanel';
import { RadioPanel } from '@/components/game/RadioPanel';
import { ResourcePanel } from '@/components/game/ResourcePanel';
import { ShelterPanel } from '@/components/game/ShelterPanel';
import { StatusBar } from '@/components/game/StatusBar';
import { ShelterView } from '@/components/shelter/ShelterView';
import { liveShelterModel } from '@/components/shelter/shelterViewModel';
import { StoryLayer } from '@/components/story/StoryLayer';
import { RadioVoiceLayer } from '@/components/radio/RadioVoiceLayer';
import { useT } from '@/i18n/useT';
import styles from './GamePage.module.css';

type Tab = 'status' | 'orders' | 'log';

export function GamePage() {
  const snapshot = useGame();
  const store = useGameStore();
  const navigate = useNavigate();
  const t = useT();
  // After a game ends, anonymous players get one quiet line about backups (if the build has a
  // cloud). Never during play.
  const sync = useSync();
  const offerAccount = sync.state === 'signed-out';
  const syncStatus = syncLabel(useOnline(), sync);
  const { game } = snapshot;
  const content = store.content;
  const model = useMemo(() => (game ? liveShelterModel(game, content) : null), [game, content]);
  // Phones in landscape show orders or the log, one at a time; the log tab lights up on news.
  const phone = useMediaQuery(PHONE_LANDSCAPE);
  const [tab, setTab] = useState<Tab>('status');
  const logCount = game ? game.events.filter((e) => e.category !== 'radio').length : 0;
  const [seenLog, setSeenLog] = useState(logCount);
  const unseen = tab !== 'log' && logCount > seenLog;
  const showTab = (next: Tab) => {
    setSeenLog(logCount);
    setTab(next);
  };
  // Leaving the game screen (menu, saves, back button) pauses and saves; the game stays current.
  useEffect(() => () => store.setSpeed('paused'), [store]);

  if (!snapshot.ready)
    return (
      <p className={styles.loading}>
        {snapshot.storageBlocked ? t('game.olderTab') : t('game.loading')}
      </p>
    );
  if (!game || !model) return <Navigate to={ROUTES.home} replace />;

  const over = game.status !== 'running';
  const lastDay = Math.ceil(game.tick / 24);

  const newGame = async () => {
    await store.abandonGame();
    void navigate(ROUTES.newGame);
  };

  const saveLabel = snapshot.saveError
    ? snapshot.saveError
    : snapshot.lastSavedTick !== null
      ? t('game.savedDay', {
          day: Math.min(Math.floor(snapshot.lastSavedTick / 24) + 1, content.scenario.durationDays),
        })
      : t('game.notSaved');

  const statusPanels = (
    <>
      <HumanPanel game={game} content={content} />
      <ShelterPanel game={game} content={content} />
      <RadioPanel game={game} content={content} />
    </>
  );

  return (
    <div className={styles.page}>
      <StatusBar snapshot={snapshot} />

      <div className={styles.layout}>
        {!phone && <div className={styles.left}>{statusPanels}</div>}

        <div className={styles.center}>
          <div className={styles.view}>
            <ShelterView model={model} cropSky={phone} />
            {over && (
              <section className={styles.over} data-outcome={game.status} aria-live="assertive">
                <h2>
                  {game.status === 'survived'
                    ? t('game.survivedTitle')
                    : game.status === 'rescued'
                      ? t('game.rescuedTitle')
                      : t('game.diedTitle')}
                </h2>
                <p>
                  {game.status === 'survived'
                    ? t('game.survivedText', { days: content.scenario.durationDays })
                    : game.status === 'rescued'
                      ? t(
                          game.trips.count === 0
                            ? 'game.rescuedNone'
                            : game.trips.count === 1
                              ? 'game.rescuedOne'
                              : 'game.rescuedMany',
                          { day: lastDay, count: game.trips.count },
                        )
                      : t('game.diedText', {
                          day: lastDay,
                          cause: game.human.causeOfDeath ?? t('game.deterioratingHealth'),
                        })}
                </p>
                <p className={styles.meta}>{t('game.seed', { seed: game.seed })}</p>
                <div className={styles.overActions}>
                  {(game.journal?.entries.length ?? 0) > 0 && (
                    <Button variant="ghost" onClick={() => store.openJournal()}>
                      {t('game.readJournal')}
                    </Button>
                  )}
                  <Button onClick={() => void newGame()}>{t('game.newGame')}</Button>
                </div>
                {offerAccount && (
                  <p className={styles.offer}>
                    <Link to={ROUTES.account}>{accountPitch()}</Link>
                  </p>
                )}
              </section>
            )}
          </div>
          <ResourcePanel game={game} content={content} />
        </div>

        <div className={styles.right} data-tab={phone ? tab : undefined}>
          <div className={styles.tabs} role="tablist" aria-label={t('game.sidePanel')}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'status'}
              onClick={() => showTab('status')}
            >
              {t('game.tabStatus')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'orders'}
              onClick={() => showTab('orders')}
            >
              {t('game.tabOrders')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'log'}
              data-unseen={unseen ? 'yes' : undefined}
              onClick={() => showTab('log')}
            >
              {t('game.tabLog')}
            </button>
          </div>
          {phone && <div className={styles.status}>{statusPanels}</div>}
          <div className={styles.orders}>
            <DecisionPanel game={game} content={content} />
          </div>
          <div className={styles.log}>
            <EventLog events={game.events} content={content} />
          </div>
        </div>
      </div>

      <footer className={styles.footer}>
        <span>{t('game.seed', { seed: game.seed })}</span>
        <span>{saveLabel}</span>
        {sync.user && (
          <span className={styles.sync} data-tone={syncStatus.tone} title={syncStatus.text}>
            ● {syncStatus.text}
          </span>
        )}
        <button type="button" onClick={() => void store.save()}>
          {t('game.saveNow')}
        </button>
        <Link to={ROUTES.account}>{t('game.savesAccount')}</Link>
        <Link to={ROUTES.home}>{t('game.menu')}</Link>
        {!over && (
          <button type="button" onClick={() => void newGame()}>
            {t('game.abandon')}
          </button>
        )}
      </footer>

      <RadioVoiceLayer game={game} />
      <StoryLayer
        game={game}
        content={content}
        introPending={snapshot.introPending}
        journal={snapshot.journal}
      />
    </div>
  );
}
