import {
  abandonJournal,
  advance,
  advanceDay,
  createGame,
  deserializeGame,
  claimTripBonus,
  goOutside,
  INITIAL_PLAYBACK,
  serializeGame,
  SUPPLIES_PAGE_ID,
  setDecisions,
  takeMedicalUnit,
  crankLantern,
  ticksForElapsed,
  transmit,
  type TransmitRequest,
  writeReflection,
  type PlaybackSpeed,
  type PlaybackState,
} from '@/engine';
import type { EquipmentId } from '@/types/shelter.types';
import type { JournalMood } from '@/types/journal.types';
import type {
  DailyDecisions,
  Gender,
  SimulationContent,
  SimulationState,
  TripPlan,
} from '@/types/simulation.types';
import type { GameSaves } from '@/app/persistence/gameSaves';
import { summarize } from '@/app/persistence/summary';
import { t } from '@/i18n/i18n';

export interface GameSnapshot {
  /** Saved game discovered on start-up has been checked. */
  ready: boolean;
  /** Storage waits for another tab, still running an older version, to be closed. */
  storageBlocked: boolean;
  game: SimulationState | null;
  playback: PlaybackState;
  /** Why playback stopped on its own, shown to the player. */
  pauseReason: string | null;
  saveError: string | null;
  lastSavedTick: number | null;
  /** A new game was just started: its opening sequence has not been shown yet. */
  introPending: boolean;
  /** The journal is open, on this page (null: the latest). Time stands still meanwhile. */
  journal: { entryId: string | null } | null;
}

/** What holds playback still: story popups, the journal, or the radio transmitter. */
type Hold = 'story' | 'journal' | 'rotate' | 'radio' | 'map';

type Listener = () => void;

const AUTOSAVE_EVERY_MS = 5000;
const AUTO_RESUME_MS = 7000;

/**
 * Bridges the pure engine and React: owns the current game, drives playback with
 * requestAnimationFrame and autosaves. React subscribes via useSyncExternalStore.
 * Contains no simulation rules.
 */
export class GameStore {
  /** Each game plays with its own scenario's content. */
  #contentFor: (scenarioId: string) => SimulationContent;
  #storage: GameSaves;
  #listeners = new Set<Listener>();
  #snapshot: GameSnapshot = {
    ready: false,
    storageBlocked: false,
    game: null,
    playback: INITIAL_PLAYBACK,
    pauseReason: null,
    saveError: null,
    lastSavedTick: null,
    introPending: false,
    journal: null,
  };
  /** Speed to return to once everything holding playback (popups, the journal) is closed. */
  #resumeSpeed: PlaybackSpeed | null = null;
  #holds = new Set<Hold>();
  #frame: number | null = null;
  /** Restarts the clock a few seconds after an event paused it, so play never stalls unnoticed. */
  #autoResume: ReturnType<typeof setTimeout> | null = null;
  #lastFrameTime = 0;
  #saving: Promise<void> = Promise.resolve();
  /** Real time of the last autosave while playing (ms). */
  #lastAutosave = 0;

  /** `content`: one bundle for every game, or the bundle of each scenario id. */
  constructor(
    content: SimulationContent | ((scenarioId: string) => SimulationContent),
    storage: GameSaves,
  ) {
    this.#contentFor = typeof content === 'function' ? content : () => content;
    this.#storage = storage;
  }

  /** The content of the game being played (with no game, the first scenario's). */
  get content(): SimulationContent {
    return this.#content;
  }

  /** The content of a scenario (to prepare a new game of it). */
  contentOf(scenarioId: string): SimulationContent {
    return this.#contentFor(scenarioId);
  }

  get #content(): SimulationContent {
    return this.#contentFor(this.#snapshot.game?.scenarioId ?? '');
  }

  subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): GameSnapshot => this.#snapshot;

  #set(patch: Partial<GameSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const listener of this.#listeners) listener();
  }

  // --- Lifecycle -------------------------------------------------------------------------------

  setStorageBlocked(): void {
    if (!this.#snapshot.ready) this.#set({ storageBlocked: true });
  }

  async init(): Promise<void> {
    if (this.#snapshot.ready) return;
    await this.#load();
  }

  /**
   * Loads the game to play again from storage: after the player picked another saved game, or
   * after a sync brought a newer version of this one. Waits for pending saves first.
   */
  async reload(): Promise<void> {
    this.#stopLoop();
    this.#clearHolds();
    await this.#saving;
    await this.#load();
  }

  /** Reloads only while nothing is playing, so a sync never yanks a game from the player. */
  async reloadIfIdle(): Promise<void> {
    if (this.#snapshot.playback.speed !== 'paused' || this.#resumeSpeed) return;
    await this.reload();
  }

  async #load(): Promise<void> {
    let saved: Awaited<ReturnType<GameSaves['load']>>;
    try {
      saved = await this.#storage.load();
    } catch (error) {
      this.#set({
        ready: true,
        storageBlocked: false,
        game: null,
        saveError: `Saved game could not be loaded: ${String(error)}`,
      });
      return;
    }
    const base = {
      playback: INITIAL_PLAYBACK,
      pauseReason: null,
      introPending: false,
      storageBlocked: false,
      journal: null,
    };
    if (!saved) {
      this.#set({ ...base, ready: true, game: null, lastSavedTick: null, saveError: null });
      return;
    }
    try {
      const game = deserializeGame(saved.data).state;
      this.#set({ ...base, ready: true, game, lastSavedTick: game.tick, saveError: null });
    } catch (error) {
      // The last save is damaged: fall back to the one before it, which is kept for this.
      try {
        if (!saved.backup) throw error;
        const game = deserializeGame(saved.backup).state;
        this.#set({
          ...base,
          ready: true,
          game,
          lastSavedTick: game.tick,
          saveError: 'The last save was damaged: restored the one before it.',
        });
      } catch {
        this.#set({
          ...base,
          ready: true,
          game: null,
          saveError: `Saved game could not be loaded: ${String(error)}`,
        });
      }
    }
  }

  startNewGame(
    seed: number,
    purchased: EquipmentId[],
    gender: Gender = 'male',
    scenarioId = '',
  ): void {
    this.#stopLoop();
    const game = createGame({ seed, purchased, gender }, this.#contentFor(scenarioId));
    this.#clearHolds();
    this.#set({
      game,
      playback: INITIAL_PLAYBACK,
      pauseReason: null,
      introPending: true,
      journal: null,
    });
    // The previous game stays saved as it was; this one gets its own session.
    this.#saving = this.#saving.then(() => this.#storage.begin());
    void this.save();
  }

  /**
   * Leaves the game. It stays in the saved games: as abandoned if it was still running,
   * otherwise with its outcome.
   */
  async abandonGame(): Promise<void> {
    this.#stopLoop();
    this.#clearHolds();
    const current = this.#snapshot.game;
    // A finished game keeps its outcome; only one still running is recorded as abandoned, with a
    // last page in its journal.
    const game = current?.status === 'running' ? abandonJournal(current, this.#content) : current;
    if (game?.status === 'running') {
      const summary = { ...summarize(game), status: 'abandoned' as const };
      this.#saving = this.#saving
        .then(() => this.#storage.save(serializeGame(game, new Date().toISOString()), summary))
        .catch(() => undefined);
    }
    this.#saving = this.#saving.then(() => this.#storage.close());
    this.#set({
      game: null,
      playback: INITIAL_PLAYBACK,
      pauseReason: null,
      lastSavedTick: null,
      introPending: false,
      journal: null,
    });
    await this.#saving;
  }

  /** The intro ended: the survivor's first act is to count the supplies, in the journal. */
  finishIntro(): void {
    this.#set({ introPending: false });
    const entries = this.#snapshot.game?.journal?.entries ?? [];
    if (entries.length === 1 && entries[0]?.id === SUPPLIES_PAGE_ID)
      this.openJournal(SUPPLIES_PAGE_ID);
  }

  /** A story popup opened: pause, remembering the speed to resume at. */
  holdForStory(): void {
    this.#hold('story');
  }

  /** Every story popup was dismissed: resume if playback was running when they arrived. */
  releaseStory(): void {
    this.#release('story');
  }

  /** A phone turned upright: the game cannot be played, so the clock waits. */
  holdForRotation(): void {
    this.#hold('rotate');
  }

  /** Back to landscape: resume if playback was running when the phone was turned. */
  releaseRotation(): void {
    this.#release('rotate');
  }

  /**
   * Opens the journal (on a page, or the latest). The clock stops while it is open: nothing is
   * simulated, so reading costs no food, water or power.
   */
  openJournal(entryId: string | null = null): void {
    if (!this.#snapshot.game) return;
    this.#hold('journal');
    this.#set({ journal: { entryId } });
  }

  /** Closes the journal; time resumes as it was (sleep goes on, if a page interrupted it). */
  closeJournal(): void {
    if (!this.#snapshot.journal) return;
    this.#set({ journal: null });
    this.#release('journal');
  }

  /** The radio transmitter opened: the clock waits while the player picks a message. */
  holdForRadio(): void {
    this.#hold('radio');
  }

  /** The transmitter was closed: time resumes as it was. */
  releaseRadio(): void {
    this.#release('radio');
  }

  /** The exploration map opened: the clock waits while the player plans the trip. */
  holdForMap(): void {
    this.#hold('map');
  }

  /** The map was closed: time resumes as it was. */
  releaseMap(): void {
    this.#release('map');
  }

  /** Sends a predefined radio message (or reply), if it can be sent now. */
  transmit(request: TransmitRequest): void {
    const game = this.#snapshot.game;
    if (!game) return;
    const next = transmit(game, this.#content, request);
    if (next === game) return;
    this.#set({ game: next });
    void this.save();
  }

  /** Saves the player's mood and reflection on a journal page. */
  saveJournalEntry(entryId: string, mood: JournalMood | null, reflection: string): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({
      game: writeReflection(game, entryId, mood, reflection, new Date().toISOString()),
    });
    void this.save();
  }

  #hold(reason: Hold): void {
    this.#holds.add(reason);
    const speed = this.#snapshot.playback.speed;
    if (speed === 'paused') return;
    this.#resumeSpeed = speed;
    this.#stopLoop();
    this.#set({ playback: { speed: 'paused', accumulatorMs: 0 } });
  }

  /** Resumes once nothing holds playback any more, if it was running when the first hold came. */
  #release(reason: Hold): void {
    this.#holds.delete(reason);
    if (this.#holds.size > 0) return;
    const speed = this.#resumeSpeed;
    this.#resumeSpeed = null;
    if (speed && this.#snapshot.game?.status === 'running') this.setSpeed(speed);
  }

  #clearHolds(): void {
    this.#cancelAutoResume();
    this.#holds.clear();
    this.#resumeSpeed = null;
  }

  // --- Player actions --------------------------------------------------------------------------

  updateDecisions(decisions: Partial<DailyDecisions>): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: setDecisions(game, decisions, this.#content) });
    void this.save();
  }

  /** Sends the survivor outside (from the next hour) with the chosen plan, if allowed. */
  goOutside(plan?: TripPlan): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: goOutside(game, this.#content, plan) });
    void this.save();
  }

  /** The optional video was watched: a relief crate waits on the way back from this trip. */
  claimTripBonus(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: claimTripBonus(game) });
    void this.save();
  }

  /** The trip screen is done: let the trip play out, even if the player had paused before. */
  resumeTrip(): void {
    this.releaseStory();
    if (this.#snapshot.playback.speed === 'paused' && this.#snapshot.game?.status === 'running')
      this.setSpeed('normal');
  }

  /** Uses one medical unit now, if anything needs it. */
  takeMedical(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: takeMedicalUnit(game, this.#content) });
    void this.save();
  }

  /** Cranks the lantern back to full now, if it can be. */
  crankLantern(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: crankLantern(game, this.#content) });
    void this.save();
  }

  stepDay(): void {
    this.#clearHolds();
    this.#applyAdvance((g) => advanceDay(g, this.#content, { stopOnCritical: true }));
  }

  setSpeed(speed: PlaybackSpeed): void {
    // The player (or the last closed popup) takes control: nothing is held any more.
    this.#clearHolds();
    if (!this.#snapshot.game || this.#snapshot.game.status !== 'running') speed = 'paused';
    this.#set({ playback: { speed, accumulatorMs: 0 }, pauseReason: null });
    if (speed === 'paused') {
      this.#stopLoop();
      void this.save();
    } else {
      this.#startLoop();
    }
  }

  // --- Persistence -----------------------------------------------------------------------------

  /** Queues a save of the current state; saves run one after another, in order. */
  save(): Promise<void> {
    const game = this.#snapshot.game;
    if (!game) return this.#saving;
    this.#lastAutosave = performance.now();
    this.#saving = this.#saving
      .then(() =>
        this.#storage.save(serializeGame(game, new Date().toISOString()), summarize(game)),
      )
      .then(() => this.#set({ lastSavedTick: game.tick, saveError: null }))
      .catch((error: unknown) => this.#set({ saveError: `Could not save: ${String(error)}` }));
    return this.#saving;
  }

  // --- Internals -------------------------------------------------------------------------------

  #applyAdvance(fn: (game: SimulationState) => ReturnType<typeof advance>): void {
    const game = this.#snapshot.game;
    if (!game || game.status !== 'running') return;
    const result = fn(game);
    if (result.interruptedBy === 'journal') {
      // Lying down on a third day: a new page. Read it before sleep goes on.
      this.#set({ game: result.state });
      this.openJournal(result.state.journal?.entries.at(-1)?.id ?? null);
      void this.save();
      return;
    }
    const crossedDay = Math.floor(result.state.tick / 24) !== Math.floor(game.tick / 24);
    const patch: Partial<GameSnapshot> = { game: result.state };
    if (result.interruptedBy) {
      if (this.#snapshot.playback.speed !== 'paused')
        this.#resumeSpeed = this.#snapshot.playback.speed;
      patch.playback = { speed: 'paused', accumulatorMs: 0 };
      patch.pauseReason =
        result.interruptedBy === 'game-over'
          ? null
          : t('game.pausedEvent', { seconds: AUTO_RESUME_MS / 1000 });
      this.#stopLoop();
      if (result.interruptedBy !== 'game-over') this.#scheduleAutoResume();
    }
    this.#set(patch);
    // Every day, every stop, and at least every few seconds of play, so closing the app loses
    // next to nothing.
    if (
      crossedDay ||
      result.interruptedBy ||
      performance.now() - this.#lastAutosave > AUTOSAVE_EVERY_MS
    )
      void this.save();
  }

  #scheduleAutoResume(): void {
    this.#cancelAutoResume();
    if (!this.#resumeSpeed) return;
    this.#autoResume = setTimeout(() => {
      this.#autoResume = null;
      // A popup or the journal holds the clock: it resumes when they close.
      if (this.#holds.size > 0) return;
      const speed = this.#resumeSpeed;
      if (speed && this.#snapshot.playback.speed === 'paused') this.setSpeed(speed);
    }, AUTO_RESUME_MS);
  }

  #cancelAutoResume(): void {
    if (this.#autoResume === null) return;
    clearTimeout(this.#autoResume);
    this.#autoResume = null;
  }

  #startLoop(): void {
    if (this.#frame !== null) return;
    this.#lastFrameTime = performance.now();
    const loop = (now: number) => {
      this.#frame = null;
      const elapsed = now - this.#lastFrameTime;
      this.#lastFrameTime = now;
      const game = this.#snapshot.game;
      const awake = Boolean(game && game.human.alive && !game.human.asleep && !game.expedition);
      const { ticks, playback } = ticksForElapsed(
        this.#snapshot.playback,
        elapsed,
        this.#content.config,
        48,
        awake,
      );
      if (playback.speed === 'paused') return;
      this.#snapshot = { ...this.#snapshot, playback };
      if (ticks > 0)
        this.#applyAdvance((g) => advance(g, ticks, this.#content, { stopOnCritical: true }));
      if (this.#snapshot.playback.speed !== 'paused') this.#frame = requestAnimationFrame(loop);
    };
    this.#frame = requestAnimationFrame(loop);
  }

  #stopLoop(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }
}
