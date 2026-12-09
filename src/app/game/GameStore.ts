import {
  advance,
  advanceDay,
  advanceHour,
  createGame,
  deserializeGame,
  claimTripBonus,
  goOutside,
  INITIAL_PLAYBACK,
  serializeGame,
  setDecisions,
  takeMedicalUnit,
  crankLantern,
  ticksForElapsed,
  type PlaybackSpeed,
  type PlaybackState,
} from '@/engine';
import type { EquipmentId } from '@/types/shelter.types';
import type { DailyDecisions, SimulationContent, SimulationState } from '@/types/simulation.types';
import type { GameSaves } from '@/app/persistence/gameSaves';
import { summarize } from '@/app/persistence/summary';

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
}

type Listener = () => void;

const AUTOSAVE_EVERY_MS = 5000;

/**
 * Bridges the pure engine and React: owns the current game, drives playback with
 * requestAnimationFrame and autosaves. React subscribes via useSyncExternalStore.
 * Contains no simulation rules.
 */
export class GameStore {
  #content: SimulationContent;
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
  };
  /** Speed to return to once the story popups that interrupted playback are dismissed. */
  #resumeSpeed: PlaybackSpeed | null = null;
  #frame: number | null = null;
  #lastFrameTime = 0;
  #saving: Promise<void> = Promise.resolve();
  /** Real time of the last autosave while playing (ms). */
  #lastAutosave = 0;

  constructor(content: SimulationContent, storage: GameSaves) {
    this.#content = content;
    this.#storage = storage;
  }

  get content(): SimulationContent {
    return this.#content;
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
    this.#resumeSpeed = null;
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

  startNewGame(seed: number, purchased: EquipmentId[]): void {
    this.#stopLoop();
    const game = createGame({ seed, purchased }, this.#content);
    this.#resumeSpeed = null;
    this.#set({ game, playback: INITIAL_PLAYBACK, pauseReason: null, introPending: true });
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
    this.#resumeSpeed = null;
    const game = this.#snapshot.game;
    // A finished game keeps its outcome; only one still running is recorded as abandoned.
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
    });
    await this.#saving;
  }

  finishIntro(): void {
    this.#set({ introPending: false });
  }

  /** A story popup opened: pause, remembering the speed to resume at. */
  holdForStory(): void {
    const speed = this.#snapshot.playback.speed;
    if (speed === 'paused') return;
    this.#resumeSpeed = speed;
    this.#stopLoop();
    this.#set({ playback: { speed: 'paused', accumulatorMs: 0 } });
  }

  /** Every story popup was dismissed: resume if playback was running when they arrived. */
  releaseStory(): void {
    const speed = this.#resumeSpeed;
    this.#resumeSpeed = null;
    if (speed && this.#snapshot.game?.status === 'running') this.setSpeed(speed);
  }

  // --- Player actions --------------------------------------------------------------------------

  updateDecisions(decisions: Partial<DailyDecisions>): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: setDecisions(game, decisions, this.#content) });
    void this.save();
  }

  /** Sends the survivor outside (from the next hour) if allowed. */
  goOutside(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: goOutside(game, this.#content) });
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

  stepHour(): void {
    this.#resumeSpeed = null;
    this.#applyAdvance((g) => advanceHour(g, this.#content, { stopOnCritical: true }));
  }

  stepDay(): void {
    this.#resumeSpeed = null;
    this.#applyAdvance((g) => advanceDay(g, this.#content, { stopOnCritical: true }));
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.#resumeSpeed = null;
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
    const crossedDay = Math.floor(result.state.tick / 24) !== Math.floor(game.tick / 24);
    const patch: Partial<GameSnapshot> = { game: result.state };
    if (result.interruptedBy) {
      if (this.#snapshot.playback.speed !== 'paused')
        this.#resumeSpeed = this.#snapshot.playback.speed;
      patch.playback = { speed: 'paused', accumulatorMs: 0 };
      patch.pauseReason = result.interruptedBy === 'game-over' ? null : 'Paused: important event';
      this.#stopLoop();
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
