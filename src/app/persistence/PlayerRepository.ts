import type { DocumentStore, Tx } from './documentStore';
import { computeStatistics } from './statistics';
import type { PlayerProfile, PlayerStatistics, SessionRecord, SessionSummary } from './types';

/** A version of a session that came from the cloud. */
export interface RemoteSession {
  sessionId: string;
  version: number;
  updatedAt: string;
  deviceId: string;
  summary: SessionSummary;
  saveData: string;
}

export interface SaveRequest {
  /** The session being played, or null to start a new one. */
  sessionId: string | null;
  /** The version the caller last read or wrote; a mismatch means someone else changed it. */
  expectedVersion: number | null;
  data: string;
  summary: SessionSummary;
}

export interface SaveResult {
  sessionId: string;
  version: number;
  /** The save went to a new copy because the session had changed underneath the caller. */
  forked: boolean;
}

export interface RepositoryOptions {
  now?: () => string;
  uuid?: () => string;
}

type Listener = (sessionIds: string[]) => void;
type MoveListener = (from: string, to: string) => void;

const PLAYER = 'player';
const CURRENT = 'current';
const STATS = 'stats';
/**
 * Set once the old single save was imported, or found missing. (`legacyMigrated`, from the
 * first version, could be set without importing anything; it is no longer trusted.)
 */
const LEGACY_DONE = 'legacyImported';

/**
 * Everything the player keeps on this device: their profile, every survival session and the
 * statistics. All game writes go through here, in transactions, and never delete a save
 * implicitly. Independent of React, the engine and the cloud.
 */
export class PlayerRepository {
  readonly store: DocumentStore;
  #now: () => string;
  #uuid: () => string;
  #listeners = new Set<Listener>();
  #moveListeners = new Set<MoveListener>();

  constructor(store: DocumentStore, options: RepositoryOptions = {}) {
    this.store = store;
    this.#now = options.now ?? (() => new Date().toISOString());
    this.#uuid = options.uuid ?? (() => crypto.randomUUID());
  }

  /** Called after sessions change, with their ids (for the sync service). */
  onChange(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Called when the game being played moved to a new session id (a sync conflict copy). */
  onMove(listener: MoveListener): () => void {
    this.#moveListeners.add(listener);
    return () => this.#moveListeners.delete(listener);
  }

  #emit(ids: string[]): void {
    for (const l of this.#listeners) l(ids);
  }

  // --- Player --------------------------------------------------------------------------------

  /** The local player, created with a fresh UUID the first time. */
  getPlayer(): Promise<PlayerProfile> {
    return this.store.transact('write', (tx) => this.#player(tx));
  }

  async #player(tx: Tx): Promise<PlayerProfile> {
    const existing = await tx.get<PlayerProfile>('meta', PLAYER);
    if (existing) return existing;
    const now = this.#now();
    const player: PlayerProfile = {
      playerId: this.#uuid(),
      deviceId: this.#uuid(),
      createdAt: now,
      accountId: null,
      lastAccountId: null,
      lastAccountEmail: null,
      linkedAt: null,
      updatedAt: now,
    };
    await tx.put('meta', PLAYER, player);
    return player;
  }

  // --- Sessions ------------------------------------------------------------------------------

  async listSessions(): Promise<SessionRecord[]> {
    const all = await this.store.transact('read', (tx) => tx.all<SessionRecord>('sessions'));
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getSession(id: string): Promise<SessionRecord | undefined> {
    return this.store.transact('read', (tx) => tx.get<SessionRecord>('sessions', id));
  }

  async currentSessionId(): Promise<string | null> {
    return (
      (await this.store.transact('read', (tx) => tx.get<string | null>('meta', CURRENT))) ?? null
    );
  }

  async setCurrent(id: string | null): Promise<void> {
    await this.store.transact('write', (tx) => tx.put('meta', CURRENT, id));
  }

  /**
   * Saves a game in one transaction. The previous save is kept as a backup. If the session was
   * changed by someone else since the caller read it (the sync replaced it with a newer cloud
   * version, another tab saved), this save goes to a new copy instead, so neither is lost.
   */
  async saveGame(req: SaveRequest): Promise<SaveResult> {
    const result = await this.store.transact('write', async (tx) => {
      const player = await this.#player(tx);
      const now = this.#now();
      const existing = req.sessionId
        ? await tx.get<SessionRecord>('sessions', req.sessionId)
        : undefined;
      const clash =
        existing !== undefined &&
        req.expectedVersion !== null &&
        existing.version !== req.expectedVersion;
      let record: SessionRecord;
      if (existing && !clash) {
        record = {
          ...existing,
          summary: req.summary,
          saveData: req.data,
          backupData: existing.saveData,
          version: existing.version + 1,
          syncStatus: existing.ownerId ? 'pending' : 'local',
          updatedAt: now,
          deviceId: player.deviceId,
        };
      } else {
        const ownerId = existing ? existing.ownerId : player.accountId;
        record = {
          sessionId: this.#uuid(),
          playerId: player.playerId,
          ownerId,
          summary: req.summary,
          saveData: req.data,
          backupData: null,
          version: 1,
          cloudVersion: null,
          syncStatus: ownerId ? 'pending' : 'local',
          lastSyncError: null,
          createdAt: now,
          updatedAt: now,
          deviceId: player.deviceId,
          conflictOf: clash ? existing.sessionId : null,
        };
      }
      await tx.put('sessions', record.sessionId, record);
      await tx.put('meta', CURRENT, record.sessionId);
      if (req.summary.status !== 'running') await this.#writeStats(tx);
      return { sessionId: record.sessionId, version: record.version, forked: clash };
    });
    this.#emit([result.sessionId]);
    return result;
  }

  /** The session is no longer the one being played (abandoned or finished). It stays saved. */
  async closeCurrent(): Promise<void> {
    await this.setCurrent(null);
  }

  // --- Statistics ----------------------------------------------------------------------------

  async statistics(): Promise<PlayerStatistics> {
    return computeStatistics(await this.listSessions(), this.#now());
  }

  async #writeStats(tx: Tx): Promise<void> {
    const sessions = await tx.all<SessionRecord>('sessions');
    await tx.put('meta', STATS, computeStatistics(sessions, this.#now()));
  }

  // --- Accounts ------------------------------------------------------------------------------

  /**
   * Links this device's player to an account after the player signed in or signed up. Their
   * anonymous games join the account and wait for upload; games of another account stay as
   * they are. Returns how many games were adopted.
   */
  async linkAccount(accountId: string, email: string | null): Promise<number> {
    const adopted = await this.store.transact('write', async (tx) => {
      const player = await this.#player(tx);
      const now = this.#now();
      await tx.put('meta', PLAYER, {
        ...player,
        accountId,
        lastAccountId: accountId,
        lastAccountEmail: email,
        linkedAt: now,
        updatedAt: now,
      } satisfies PlayerProfile);
      const ids: string[] = [];
      for (const s of await tx.all<SessionRecord>('sessions')) {
        if (s.ownerId !== null) continue;
        await tx.put('sessions', s.sessionId, {
          ...s,
          ownerId: accountId,
          syncStatus: 'pending',
        } satisfies SessionRecord);
        ids.push(s.sessionId);
      }
      return ids;
    });
    this.#emit(adopted);
    return adopted.length;
  }

  /** Signed out: new games are anonymous again. Existing games keep their owner and stay here. */
  async unlinkAccount(): Promise<void> {
    await this.store.transact('write', async (tx) => {
      const player = await this.#player(tx);
      await tx.put('meta', PLAYER, {
        ...player,
        accountId: null,
        updatedAt: this.#now(),
      } satisfies PlayerProfile);
    });
  }

  /** The account and its cloud data were deleted: its games stay on this device, anonymous. */
  async releaseAccount(accountId: string): Promise<void> {
    await this.store.transact('write', async (tx) => {
      const player = await this.#player(tx);
      await tx.put('meta', PLAYER, {
        ...player,
        accountId: null,
        lastAccountId: null,
        lastAccountEmail: null,
        linkedAt: null,
        updatedAt: this.#now(),
      } satisfies PlayerProfile);
      for (const s of await tx.all<SessionRecord>('sessions')) {
        if (s.ownerId !== accountId) continue;
        await tx.put('sessions', s.sessionId, {
          ...s,
          ownerId: null,
          cloudVersion: null,
          syncStatus: 'local',
          lastSyncError: null,
        } satisfies SessionRecord);
      }
    });
  }

  // --- Sync bookkeeping (used by the sync service) -------------------------------------------

  /** The cloud accepted `version`. Synced only if nothing was saved meanwhile. */
  async markUploaded(id: string, version: number): Promise<void> {
    await this.#patch(id, (s) => ({
      ...s,
      cloudVersion: version,
      syncStatus: s.version === version ? 'synced' : 'pending',
      lastSyncError: null,
    }));
  }

  async markSyncError(id: string, message: string): Promise<void> {
    await this.#patch(id, (s) =>
      s.syncStatus === 'synced' ? s : { ...s, syncStatus: 'error', lastSyncError: message },
    );
  }

  /**
   * Stores a cloud version of a session, if that is safe: when the session is not here yet, or
   * when it has no local changes and the cloud copy is newer. Returns whether it was applied;
   * when it was not, the caller handles it as a conflict.
   */
  async applyRemote(remote: RemoteSession, ownerId: string): Promise<boolean> {
    const applied = await this.store.transact('write', async (tx) => {
      const local = await tx.get<SessionRecord>('sessions', remote.sessionId);
      if (local) {
        const clean = local.syncStatus === 'synced' && local.version === local.cloudVersion;
        if (!clean || remote.version <= local.version || local.ownerId !== ownerId) return false;
      }
      const player = await this.#player(tx);
      await tx.put('sessions', remote.sessionId, {
        sessionId: remote.sessionId,
        playerId: local?.playerId ?? player.playerId,
        ownerId,
        summary: remote.summary,
        saveData: remote.saveData,
        backupData: local?.saveData ?? null,
        version: remote.version,
        cloudVersion: remote.version,
        syncStatus: 'synced',
        lastSyncError: null,
        createdAt: local?.createdAt ?? remote.updatedAt,
        updatedAt: remote.updatedAt,
        deviceId: remote.deviceId,
        conflictOf: local?.conflictOf ?? null,
      } satisfies SessionRecord);
      await this.#writeStats(tx);
      return true;
    });
    if (applied) this.#emit([remote.sessionId]);
    return applied;
  }

  /**
   * Both this device and the cloud changed the same session. Keeps both: the local version
   * moves to a new session (and stays the one being played, if it was), the cloud version takes
   * the original id. Nothing is deleted. Returns the new session id.
   */
  async forkConflict(remote: RemoteSession, ownerId: string): Promise<string> {
    const forkId = this.#uuid();
    const movedCurrent = await this.store.transact('write', async (tx) => {
      const local = await tx.get<SessionRecord>('sessions', remote.sessionId);
      if (!local) throw new Error(`No local session ${remote.sessionId} to fork`);
      await tx.put('sessions', forkId, {
        ...local,
        sessionId: forkId,
        version: 1,
        cloudVersion: null,
        syncStatus: local.ownerId ? 'pending' : 'local',
        lastSyncError: null,
        conflictOf: remote.sessionId,
      } satisfies SessionRecord);
      await tx.put('sessions', remote.sessionId, {
        ...local,
        ownerId,
        summary: remote.summary,
        saveData: remote.saveData,
        backupData: null,
        version: remote.version,
        cloudVersion: remote.version,
        syncStatus: 'synced',
        lastSyncError: null,
        updatedAt: remote.updatedAt,
        deviceId: remote.deviceId,
      } satisfies SessionRecord);
      const moved = (await tx.get<string | null>('meta', CURRENT)) === remote.sessionId;
      if (moved) await tx.put('meta', CURRENT, forkId);
      await this.#writeStats(tx);
      return moved;
    });
    if (movedCurrent) for (const l of this.#moveListeners) l(remote.sessionId, forkId);
    this.#emit([forkId, remote.sessionId]);
    return forkId;
  }

  async #patch(id: string, fn: (s: SessionRecord) => SessionRecord): Promise<void> {
    await this.store.transact('write', async (tx) => {
      const s = await tx.get<SessionRecord>('sessions', id);
      if (s) await tx.put('sessions', id, fn(s));
    });
  }

  // --- Migration and erasing -----------------------------------------------------------------

  /**
   * Imports the single save of older versions as a session. The old copy is left where it was.
   * `raw` is null when there is none, undefined when it could not be read (tried again next
   * time). `summarize` returns null for a save that cannot be read: it is then not imported,
   * stays in the old slot and is tried again next time. A save already imported (the same game,
   * by `sameGame`) is not imported twice.
   */
  async migrateLegacy(
    raw: string | null | undefined,
    summarize: (raw: string) => SessionSummary | null,
    sameGame: (a: string, b: string) => boolean = (a, b) => a === b,
  ): Promise<string | null> {
    if (raw === undefined) return null;
    const id = await this.store.transact('write', async (tx) => {
      if (await tx.get<boolean>('meta', LEGACY_DONE)) return null;
      if (raw === null) {
        await tx.put('meta', LEGACY_DONE, true);
        return null;
      }
      const summary = summarize(raw);
      if (!summary) return null;
      await tx.put('meta', LEGACY_DONE, true);
      const sessions = await tx.all<SessionRecord>('sessions');
      if (sessions.some((s) => sameGame(s.saveData, raw))) return null;
      const player = await this.#player(tx);
      const now = this.#now();
      const record: SessionRecord = {
        sessionId: this.#uuid(),
        playerId: player.playerId,
        ownerId: null,
        summary,
        saveData: raw,
        backupData: null,
        version: 1,
        cloudVersion: null,
        syncStatus: 'local',
        lastSyncError: null,
        createdAt: now,
        updatedAt: now,
        deviceId: player.deviceId,
        conflictOf: null,
      };
      await tx.put('sessions', record.sessionId, record);
      const current = await tx.get<string>('meta', CURRENT);
      if (summary.status === 'running' && !current) await tx.put('meta', CURRENT, record.sessionId);
      return record.sessionId;
    });
    if (id) this.#emit([id]);
    return id;
  }

  /**
   * Takes in the games of another copy of the player stores on this device (the localStorage
   * fallback, used while IndexedDB could not open): games missing here are added, newer
   * versions replace older ones, and an account link is kept. The other copy is not changed.
   * Returns the ids taken in.
   */
  async absorb(other: DocumentStore): Promise<string[]> {
    const theirs = await other.transact('read', async (tx) => ({
      player: await tx.get<PlayerProfile>('meta', PLAYER),
      sessions: await tx.all<SessionRecord>('sessions'),
    }));
    if (!theirs.sessions.length && !theirs.player?.accountId) return [];
    const ids = await this.store.transact('write', async (tx) => {
      const taken: string[] = [];
      for (const s of theirs.sessions) {
        const mine = await tx.get<SessionRecord>('sessions', s.sessionId);
        if (mine && mine.version >= s.version) continue;
        await tx.put('sessions', s.sessionId, s);
        taken.push(s.sessionId);
      }
      const player = await this.#player(tx);
      const link = theirs.player;
      if (link?.accountId && !player.accountId && !player.lastAccountId) {
        await tx.put('meta', PLAYER, {
          ...player,
          accountId: link.accountId,
          lastAccountId: link.accountId,
          lastAccountEmail: link.lastAccountEmail,
          linkedAt: link.linkedAt,
          updatedAt: this.#now(),
        } satisfies PlayerProfile);
      }
      return taken;
    });
    if (ids.length) this.#emit(ids);
    return ids;
  }

  /** Erases every game and the player profile on this device (asked for by the player). */
  async eraseDevice(): Promise<void> {
    await this.store.transact('write', async (tx) => {
      for (const s of await tx.all<SessionRecord>('sessions'))
        await tx.delete('sessions', s.sessionId);
      for (const key of [PLAYER, CURRENT, STATS]) await tx.delete('meta', key);
    });
    this.#emit([]);
  }
}
