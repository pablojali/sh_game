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
  ticksForElapsed,
  type PlaybackSpeed,
  type PlaybackState,
} from '@/engine';
import type { EquipmentId } from '@/types/shelter.types';
import type { DailyDecisions, SimulationContent, SimulationState } from '@/types/simulation.types';
import type { SaveStorage } from '@/app/persistence/saveStorage';

export interface GameSnapshot {
  /** Saved game discovered on start-up has been checked. */
  ready: boolean;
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

/**
 * Bridges the pure engine and React: owns the current game, drives playback with
 * requestAnimationFrame and autosaves. React subscribes via useSyncExternalStore.
 * Contains no simulation rules.
 */
export class GameStore {
  #content: SimulationContent;
  #storage: SaveStorage;
  #listeners = new Set<Listener>();
  #snapshot: GameSnapshot = {
    ready: false,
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

  constructor(content: SimulationContent, storage: SaveStorage) {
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

  async init(): Promise<void> {
    if (this.#snapshot.ready) return;
    try {
      const raw = await this.#storage.load();
      const game = raw ? deserializeGame(raw).state : null;
      this.#set({ ready: true, game, lastSavedTick: game?.tick ?? null });
    } catch (error) {
      this.#set({
        ready: true,
        game: null,
        saveError: `Saved game could not be loaded: ${String(error)}`,
      });
    }
  }

  startNewGame(seed: number, purchased: EquipmentId[]): void {
    this.#stopLoop();
    const game = createGame({ seed, purchased }, this.#content);
    this.#resumeSpeed = null;
    this.#set({ game, playback: INITIAL_PLAYBACK, pauseReason: null, introPending: true });
    void this.save();
  }

  async abandonGame(): Promise<void> {
    this.#stopLoop();
    this.#resumeSpeed = null;
    this.#set({
      game: null,
      playback: INITIAL_PLAYBACK,
      pauseReason: null,
      lastSavedTick: null,
      introPending: false,
    });
    await this.#storage.clear();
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
  }

  /** Sends the survivor outside (from the next hour) if allowed. */
  goOutside(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: goOutside(game, this.#content) });
  }

  /** The optional video was watched: a relief crate waits on the way back from this trip. */
  claimTripBonus(): void {
    const game = this.#snapshot.game;
    if (!game) return;
    this.#set({ game: claimTripBonus(game) });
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

  save(): Promise<void> {
    const game = this.#snapshot.game;
    if (!game) return this.#saving;
    this.#saving = this.#saving
      .then(() => this.#storage.save(serializeGame(game, new Date().toISOString())))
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
    if (crossedDay || result.interruptedBy) void this.save();
  }

  #startLoop(): void {
    if (this.#frame !== null) return;
    this.#lastFrameTime = performance.now();
    const loop = (now: number) => {
      this.#frame = null;
      const elapsed = now - this.#lastFrameTime;
      this.#lastFrameTime = now;
      const { ticks, playback } = ticksForElapsed(
        this.#snapshot.playback,
        elapsed,
        this.#content.config,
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
