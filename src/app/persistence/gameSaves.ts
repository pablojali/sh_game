import type { PlayerRepository } from './PlayerRepository';
import type { SessionSummary } from './types';

/** What the game store needs from persistence: the game being played, and nothing else. */
export interface GameSaves {
  /** The game being played, with the previous save as a fallback. */
  load(): Promise<{ data: string; backup: string | null } | null>;
  /** The next save starts a new session. */
  begin(): void;
  save(data: string, summary: SessionSummary): Promise<void>;
  /** The game is no longer being played (it stays in the saved games). */
  close(): Promise<void>;
}

/**
 * The game store's view of the player repository: remembers which session it is playing and
 * which version it last wrote, so a session changed underneath it (by a sync) is never
 * overwritten: the repository saves to a copy instead.
 */
export class SessionSaves implements GameSaves {
  #repo: PlayerRepository;
  #sessionId: string | null = null;
  #version: number | null = null;
  #onSaved: ((sessionId: string, summary: SessionSummary, data: string) => void) | undefined;

  /** `onSaved` hears of every save of the game being played (for the play statistics). */
  constructor(
    repo: PlayerRepository,
    onSaved?: (sessionId: string, summary: SessionSummary, data: string) => void,
  ) {
    this.#repo = repo;
    this.#onSaved = onSaved;
    repo.onMove((from, to) => {
      if (this.#sessionId !== from) return;
      this.#sessionId = to;
      this.#version = 1;
    });
  }

  get sessionId(): string | null {
    return this.#sessionId;
  }

  get version(): number | null {
    return this.#version;
  }

  async load() {
    const id = await this.#repo.currentSessionId();
    const record = id ? await this.#repo.getSession(id) : undefined;
    this.#sessionId = record?.sessionId ?? null;
    this.#version = record?.version ?? null;
    return record ? { data: record.saveData, backup: record.backupData } : null;
  }

  begin(): void {
    this.#sessionId = null;
    this.#version = null;
  }

  async save(data: string, summary: SessionSummary): Promise<void> {
    const result = await this.#repo.saveGame({
      sessionId: this.#sessionId,
      expectedVersion: this.#version,
      data,
      summary,
    });
    this.#sessionId = result.sessionId;
    this.#version = result.version;
    this.#onSaved?.(result.sessionId, summary, data);
  }

  async close(): Promise<void> {
    await this.#repo.closeCurrent();
    this.begin();
  }
}
