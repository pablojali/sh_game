import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ACCOUNT_PITCH, syncLabel } from '@/app/cloud/syncLabel';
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
import styles from './GamePage.module.css';

type Tab = 'status' | 'orders' | 'log';

export function GamePage() {
  const snapshot = useGame();
  const store = useGameStore();
  const navigate = useNavigate();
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
        {snapshot.storageBlocked
          ? 'The game is open in another tab with an older version. Close that tab to continue.'
          : 'Loading shelter…'}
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
      ? `Saved · day ${Math.min(Math.floor(snapshot.lastSavedTick / 24) + 1, content.scenario.durationDays)}`
      : 'Not saved yet';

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
                    ? 'You made it out'
                    : game.status === 'rescued'
                      ? 'Rescued'
                      : 'You did not survive'}
                </h2>
                <p>
                  {game.status === 'survived'
                    ? `${content.scenario.durationDays} days underground. The army opened the hatch and took you to safety.`
                    : game.status === 'rescued'
                      ? `Evacuated on day ${lastDay} after ${game.trips.count} trip${game.trips.count === 1 ? '' : 's'} outside.`
                      : `Died on day ${lastDay} from ${game.human.causeOfDeath ?? 'deteriorating health'}.`}
                </p>
                <p className={styles.meta}>Seed {game.seed}</p>
                <div className={styles.overActions}>
                  {(game.journal?.entries.length ?? 0) > 0 && (
                    <Button variant="ghost" onClick={() => store.openJournal()}>
                      Read your journal
                    </Button>
                  )}
                  <Button onClick={() => void newGame()}>New game</Button>
                </div>
                {offerAccount && (
                  <p className={styles.offer}>
                    <Link to={ROUTES.account}>{ACCOUNT_PITCH}</Link>
                  </p>
                )}
              </section>
            )}
          </div>
          <ResourcePanel game={game} content={content} />
        </div>

        <div className={styles.right} data-tab={phone ? tab : undefined}>
          <div className={styles.tabs} role="tablist" aria-label="Side panel">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'status'}
              onClick={() => showTab('status')}
            >
              Status
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'orders'}
              onClick={() => showTab('orders')}
            >
              Orders
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'log'}
              data-unseen={unseen ? 'yes' : undefined}
              onClick={() => showTab('log')}
            >
              Log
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
        <span>Seed {game.seed}</span>
        <span>{saveLabel}</span>
        {sync.user && (
          <span className={styles.sync} data-tone={syncStatus.tone} title={syncStatus.text}>
            ● {syncStatus.text}
          </span>
        )}
        <button type="button" onClick={() => void store.save()}>
          Save now
        </button>
        <Link to={ROUTES.account}>Saves &amp; account</Link>
        <Link to={ROUTES.home}>Menu</Link>
        {!over && (
          <button type="button" onClick={() => void newGame()}>
            Abandon
          </button>
        )}
      </footer>

      <StoryLayer
        game={game}
        content={content}
        introPending={snapshot.introPending}
        journal={snapshot.journal}
      />
    </div>
  );
}
