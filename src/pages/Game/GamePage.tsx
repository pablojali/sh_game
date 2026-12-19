import { useEffect, useMemo, useState } from 'react';
import { clockView, goOutsideBlocker, medicalBlocker } from '@/engine';
import { Link, Navigate, useNavigate } from 'react-router';
import { accountPitch, syncLabel } from '@/app/cloud/syncLabel';
import { useOnline, useSync } from '@/app/player/playerContext';
import { useGame, useGameStore } from '@/app/game/gameContext';
import { ROUTES } from '@/app/routes/paths';
import { PHONE_LANDSCAPE, useMediaQuery } from '@/app/useMediaQuery';
import { Button } from '@/components/common/Button';
import { EventLog } from '@/components/game/EventLog';
import { HumanPanel } from '@/components/game/HumanPanel';
import { GaugeGroup, OrderBar, ResourceChips, SpeedIcon } from '@/components/game/Hud';
import { shelterGauges, survivorGauges } from '@/components/game/hudGauges';
import { ShelterPanel } from '@/components/game/ShelterPanel';
import { Icon } from '@/components/icons/Icon';
import { ShelterView, type HotspotId } from '@/components/shelter/ShelterView';
import { ExplorationMap } from '@/components/trip/ExplorationMap';
import { RadioDialog } from '@/components/radio/RadioDialog';
import { liveShelterModel } from '@/components/shelter/shelterViewModel';
import { StoryLayer } from '@/components/story/StoryLayer';
import { RadioVoiceLayer } from '@/components/radio/RadioVoiceLayer';
import { useT } from '@/i18n/useT';
import styles from './GamePage.module.css';

/** What is open over the picture: one panel at a time. */
type Sheet = 'survivor' | 'shelter' | 'log' | 'menu';

/**
 * The game screen: the shelter picture fills the screen and the controls sit on top of it.
 * The survivor and the shelter show as gauges that open their panels; supplies and orders are
 * always in view; the hatch, radio, journal and medical kit in the picture can be clicked.
 */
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
  const phone = useMediaQuery(PHONE_LANDSCAPE);
  // Held upright, the whole picture is shown rather than cut to fill the screen.
  const portrait = useMediaQuery('(orientation: portrait)');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [exploring, setExploring] = useState(false);
  // The radio in the picture opens the console (listener clip and calls) straight away.
  const [onAir, setOnAir] = useState(false);
  const [toast, setToast] = useState<{ text: string; seq: number } | null>(null);
  // The log button lights up on news.
  const logCount = game ? game.events.filter((e) => e.category !== 'radio').length : 0;
  const [seenLog, setSeenLog] = useState(logCount);
  const unseen = sheet !== 'log' && logCount > seenLog;
  const toggle = (next: Sheet) => {
    if (next === 'log' || sheet === 'log') setSeenLog(logCount);
    setSheet((open) => (open === next ? null : next));
  };
  // Leaving the game screen (menu, saves, back button) pauses and saves; the game stays current.
  useEffect(() => () => store.setSpeed('paused'), [store]);
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!snapshot.ready)
    return (
      <p className={styles.loading}>
        {snapshot.storageBlocked ? t('game.olderTab') : t('game.loading')}
      </p>
    );
  if (!game || !model) return <Navigate to={ROUTES.home} replace />;

  const over = game.status !== 'running';
  const running = !over;
  const lastDay = Math.ceil(game.tick / 24);
  const clock = clockView(game, content);
  const pages = game.journal?.entries.length ?? 0;
  const say = (text: string) => setToast((last) => ({ text, seq: (last?.seq ?? 0) + 1 }));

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

  // Only what is in the picture can be clicked.
  const hotspots: { id: HotspotId; label: string }[] = [
    { id: 'hatch', label: game.expedition ? t('radio.outsideNow') : t('radio.goOutside') },
    ...(model.items.radio !== 'absent' ? [{ id: 'radio' as const, label: t('radio.title') }] : []),
    { id: 'journal', label: t('journal.button') },
    ...(model.items.medicalSupplies !== 'absent'
      ? [
          {
            id: 'medical' as const,
            label: t('survivor.useMedical', { count: game.resources.medicalUnits }),
          },
        ]
      : []),
  ];
  const onHotspot = (id: HotspotId) => {
    if (id === 'journal') {
      store.openJournal();
    } else if (id === 'radio') {
      setOnAir(true);
    } else if (id === 'hatch') {
      const blocker = goOutsideBlocker(game, content);
      if (blocker) say(blocker);
      else setExploring(true);
    } else {
      const blocker = medicalBlocker(game, content);
      if (blocker) say(blocker);
      else store.takeMedical();
    }
  };

  const sheetBody =
    sheet === 'survivor' ? (
      <HumanPanel game={game} content={content} />
    ) : sheet === 'shelter' ? (
      <ShelterPanel game={game} content={content} />
    ) : sheet === 'log' ? (
      <EventLog events={game.events} content={content} />
    ) : sheet === 'menu' ? (
      <div className={styles.menu}>
        <span>{t('game.seed', { seed: game.seed })}</span>
        <span>{saveLabel}</span>
        {sync.user && (
          <span className={styles.sync} data-tone={syncStatus.tone}>
            ● {syncStatus.text}
          </span>
        )}
        <button type="button" onClick={() => store.openJournal()}>
          <Icon name="book" size={14} />{' '}
          {pages === 1 ? t('clock.journalOne') : t('clock.journalMany', { count: pages })}
        </button>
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
      </div>
    ) : null;
  const sheetSide = sheet === 'log' || sheet === 'menu' ? 'right' : 'left';

  return (
    <div className={styles.page} data-phone={phone ? 'yes' : undefined}>
      <ShelterView
        model={model}
        className={styles.picture}
        cropSky={phone}
        fill={!portrait}
        hotspots={over ? [] : hotspots}
        onHotspot={onHotspot}
      />

      {/* Under the controls, so they still work while a panel is open. */}
      {sheet && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label={t('hud.close')}
          onClick={() => setSheet(null)}
        />
      )}

      <div className={styles.topLeft}>
        <div className={`${styles.glass} ${styles.day}`}>
          <span className={styles.dayNumber}>
            {t('clock.day')} <strong>{clock.dayNumber}</strong> / {content.scenario.durationDays}
          </span>
          <span className={styles.date}>
            {clock.dateLabel} · {clock.timeLabel}
          </span>
          <span className={styles.progress} aria-label={t('clock.progress')}>
            <i style={{ width: `${clock.progress * 100}%` }} />
          </span>
        </div>
        <GaugeGroup
          label={t('survivor.title')}
          gauges={survivorGauges(game, t)}
          open={sheet === 'survivor'}
          onOpen={() => toggle('survivor')}
        />
        <GaugeGroup
          label={t('shelter.title')}
          gauges={shelterGauges(game, t)}
          open={sheet === 'shelter'}
          onOpen={() => toggle('shelter')}
        />
      </div>

      <div className={styles.topRight} role="toolbar" aria-label={t('clock.controls')}>
        {(['paused', 'normal'] as const).map((speed) => (
          <button
            key={speed}
            type="button"
            className={`${styles.glass} ${styles.button}`}
            title={t(speed === 'paused' ? 'clock.pause' : 'clock.play')}
            aria-label={t(speed === 'paused' ? 'clock.pause' : 'clock.play')}
            aria-pressed={snapshot.playback.speed === speed}
            disabled={!running}
            onClick={() => store.setSpeed(speed)}
          >
            <SpeedIcon speed={speed} />
          </button>
        ))}
        <button
          type="button"
          className={`${styles.glass} ${styles.button}`}
          disabled={!running}
          onClick={() => store.stepDay()}
          title={t('clock.advanceDay')}
        >
          +1d
        </button>
        <button
          type="button"
          className={`${styles.glass} ${styles.button} ${styles.log}`}
          aria-expanded={sheet === 'log'}
          data-unseen={unseen ? 'yes' : undefined}
          title={t('game.eventLog')}
          onClick={() => toggle('log')}
        >
          <Icon name="list" size={16} />
          {t('game.tabLog')}
        </button>
        <button
          type="button"
          className={`${styles.glass} ${styles.button}`}
          aria-expanded={sheet === 'menu'}
          title={t('hud.options')}
          aria-label={t('hud.options')}
          onClick={() => toggle('menu')}
        >
          <Icon name="menu" size={16} />
        </button>
      </div>

      {(snapshot.pauseReason || toast) && (
        <p className={styles.notice} key={toast?.seq} role="status">
          {toast?.text ?? snapshot.pauseReason}
        </p>
      )}

      <div className={styles.bottom}>
        <ResourceChips game={game} content={content} />
        <OrderBar game={game} content={content} />
      </div>

      {sheet && (
        <div className={styles.sheet} data-side={sheetSide} data-sheet>
          <button
            type="button"
            className={styles.close}
            aria-label={t('hud.close')}
            onClick={() => setSheet(null)}
          >
            <Icon name="close" size={14} />
          </button>
          {sheetBody}
        </div>
      )}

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

      {onAir && <RadioDialog game={game} content={content} onClose={() => setOnAir(false)} />}
      {exploring && (
        <ExplorationMap game={game} content={content} onClose={() => setExploring(false)} />
      )}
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
