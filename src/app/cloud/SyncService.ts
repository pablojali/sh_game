import { deserializeGame } from '@/engine';
import type { PlayerRepository } from '@/app/persistence/PlayerRepository';
import type { SessionRecord } from '@/app/persistence/types';
import type { Connectivity } from './connectivity';
import type { CloudBackend, CloudSave, CloudUser, SignUpResult } from './types';

/**
 * - disabled: this build has no cloud;
 * - signed-out: anonymous player (the default);
 * - offline / syncing / synced / pending (changes waiting) / error (will retry).
 */
export type SyncState =
  'disabled' | 'signed-out' | 'offline' | 'syncing' | 'synced' | 'pending' | 'error';

export interface SyncSnapshot {
  state: SyncState;
  user: CloudUser | null;
  lastSyncedAt: string | null;
  error: string | null;
  /** Sessions kept twice because this device and the cloud both changed them. */
  conflicts: number;
}

export interface SyncOptions {
  repo: PlayerRepository;
  /** Loads the cloud client; null when this build has no cloud. Called only when needed. */
  loadBackend: (() => Promise<CloudBackend>) | null;
  /** Whether the cloud client kept a signed-in session on this device (checked without it). */
  hasStoredSession?: () => boolean;
  connectivity: Connectivity;
  /** Debounce after a local save before uploading (ms). */
  debounceMs?: number;
  /** Background sync interval while signed in and online (ms). */
  intervalMs?: number;
  now?: () => string;
}

const MAX_BACKOFF_MS = 5 * 60_000;

/** Same instant, whatever the formatting (the database rewrites timestamps). */
function sameTime(a: string, b: string): boolean {
  return Date.parse(a) === Date.parse(b);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Keeps the signed-in player's saves in the cloud, in the background. It never blocks or
 * changes gameplay, never deletes a local save, and when this device and the cloud both
 * changed a game it keeps both. Anonymous players never reach the cloud: the client is not
 * even loaded until they open an account.
 */
export class SyncService {
  #o: Required<Omit<SyncOptions, 'loadBackend'>> & Pick<SyncOptions, 'loadBackend'>;
  #backend: Promise<CloudBackend> | null = null;
  #snapshot: SyncSnapshot;
  #listeners = new Set<() => void>();
  #running: Promise<void> | null = null;
  #again = false;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #interval: ReturnType<typeof setInterval> | null = null;
  #failures = 0;
  #cleanups: (() => void)[] = [];
  #watchingAuth = false;

  constructor(options: SyncOptions) {
    this.#o = {
      debounceMs: 1500,
      intervalMs: 60_000,
      hasStoredSession: () => false,
      now: () => new Date().toISOString(),
      ...options,
    };
    this.#snapshot = {
      state: options.loadBackend ? 'signed-out' : 'disabled',
      user: null,
      lastSyncedAt: null,
      error: null,
      conflicts: 0,
    };
  }

  get enabled(): boolean {
    return this.#o.loadBackend !== null;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): SyncSnapshot => this.#snapshot;

  #set(patch: Partial<SyncSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const l of this.#listeners) l();
  }

  /** The cloud client (loaded on first use), for what is not sync: purchases. */
  backend(): Promise<CloudBackend> {
    return this.#backendNow();
  }

  #backendNow(): Promise<CloudBackend> {
    if (!this.#o.loadBackend) return Promise.reject(new Error('Cloud backup is not available'));
    this.#backend ??= this.#o.loadBackend().catch((e: unknown) => {
      this.#backend = null;
      throw e;
    });
    return this.#backend;
  }

  /**
   * Starts background sync. The cloud client is loaded only if this device is linked to an
   * account; an anonymous player's game never touches the network.
   */
  async start(): Promise<void> {
    if (!this.enabled) return;
    this.#cleanups.push(
      this.#o.connectivity.subscribe((online) => {
        if (online) this.schedule(0);
        else if (this.#snapshot.user) this.#set({ state: 'offline' });
      }),
      this.#o.repo.onChange(() => {
        if (this.#snapshot.user) this.schedule();
      }),
    );
    const player = await this.#o.repo.getPlayer();
    // Signed in on this browser, even if this copy of the player data missed the link.
    if (player.accountId || this.#o.hasStoredSession()) await this.#attach();
  }

  stop(): void {
    for (const c of this.#cleanups.splice(0)) c();
    this.#watchingAuth = false;
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#interval) clearInterval(this.#interval);
    this.#timer = null;
    this.#interval = null;
  }

  /** Loads the client, restores the signed-in user and starts syncing. */
  async #attach(): Promise<void> {
    let backend: CloudBackend;
    try {
      backend = await this.#backendNow();
    } catch (error) {
      // Offline on first load of the client, for example: try again later.
      this.#set({ state: 'error', error: message(error) });
      this.schedule(this.#backoff());
      return;
    }
    if (!this.#watchingAuth) {
      this.#watchingAuth = true;
      this.#cleanups.push(
        backend.onAuthChange((user) => {
          if (user) this.#set({ user });
        }),
      );
    }
    let user: CloudUser | null;
    try {
      user = await backend.getUser();
    } catch {
      // Offline: the stored session is checked again on the next sync.
      user = this.#snapshot.user;
    }
    let player = await this.#o.repo.getPlayer();
    if (user && player.accountId !== user.id) {
      // Signed in here, but this device's games were not linked yet: they join the account.
      await this.#o.repo.linkAccount(user.id, user.email);
      player = await this.#o.repo.getPlayer();
    }
    if (!user && player.accountId) {
      // Signed in before, still linked: keep the saves pending until the user is back.
      user = { id: player.accountId, email: player.lastAccountEmail };
    }
    this.#set({ user, state: user ? 'pending' : 'signed-out' });
    if (user) {
      this.#interval ??= setInterval(() => this.schedule(0), this.#o.intervalMs);
      this.schedule(0);
    }
  }

  /** Runs a sync soon (debounced). */
  schedule(delay = this.#o.debounceMs): void {
    if (!this.enabled) return;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.syncNow();
    }, delay);
  }

  #backoff(): number {
    return Math.min(MAX_BACKOFF_MS, 5000 * 2 ** Math.min(this.#failures, 10));
  }

  /** Syncs now. Concurrent calls share one run (and trigger one more after it). */
  syncNow(): Promise<void> {
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    this.#running = this.#run().finally(() => {
      this.#running = null;
      if (this.#again) {
        this.#again = false;
        this.schedule(0);
      }
    });
    return this.#running;
  }

  async #run(): Promise<void> {
    const user = this.#snapshot.user;
    if (!user) return;
    if (!this.#o.connectivity.online()) {
      this.#set({ state: 'offline' });
      return;
    }
    this.#set({ state: 'syncing' });
    try {
      const backend = await this.#backendNow();
      const current = await backend.getUser();
      if (!current || current.id !== user.id) {
        this.#set({ state: 'error', error: 'Sign in again to back up your games.' });
        return;
      }
      const failed = await this.#syncSessions(backend, current);
      await backend.pushStatistics(await this.#o.repo.statistics());
      if (failed > 0) throw new Error(`${String(failed)} game(s) could not be uploaded`);
      this.#failures = 0;
      const pending = (await this.#o.repo.listSessions()).some(
        (s) => s.ownerId === user.id && s.syncStatus !== 'synced',
      );
      this.#set({
        state: pending ? 'pending' : 'synced',
        error: null,
        lastSyncedAt: this.#o.now(),
      });
      if (pending) this.#again = true;
    } catch (error) {
      this.#failures += 1;
      this.#set({
        state: this.#o.connectivity.online() ? 'error' : 'offline',
        error: message(error),
      });
      this.schedule(this.#backoff());
    }
  }

  /** One pass over this account's saves. Returns how many sessions failed. */
  async #syncSessions(backend: CloudBackend, user: CloudUser): Promise<number> {
    const repo = this.#o.repo;
    const remote = new Map((await backend.listSaves()).map((r) => [r.sessionId, r]));
    const locals = (await repo.listSessions()).filter((s) => s.ownerId === user.id);
    let failed = 0;
    let conflicts = 0;

    const fetchValid = async (id: string): Promise<CloudSave | null> => {
      const save = await backend.getSave(id);
      if (!save) return null;
      try {
        deserializeGame(save.saveData);
        return save;
      } catch {
        return null; // A damaged cloud copy is never brought onto the device.
      }
    };

    for (const local of locals) {
      const r = remote.get(local.sessionId);
      remote.delete(local.sessionId);
      try {
        const clean = local.syncStatus === 'synced' && local.version === local.cloudVersion;
        if (clean) {
          if (r && r.version > local.version) {
            const save = await fetchValid(local.sessionId);
            if (save && !(await repo.applyRemote(save, user.id))) this.#again = true;
          } else if (!r) {
            await this.#push(backend, local, null); // The cloud lost it: upload again.
          }
          continue;
        }
        if (r && r.version === local.version && sameTime(r.updatedAt, local.updatedAt)) {
          await repo.markUploaded(local.sessionId, local.version); // An earlier upload landed.
        } else if (!r || r.version === local.cloudVersion) {
          await this.#push(backend, local, r ? r.version : null);
        } else {
          const save = await fetchValid(local.sessionId);
          if (save) {
            await repo.forkConflict(save, user.id);
            conflicts += 1;
          }
          this.#again = true;
        }
      } catch (error) {
        failed += 1;
        await repo.markSyncError(local.sessionId, message(error));
      }
    }

    // Games played on other devices.
    for (const r of remote.values()) {
      try {
        const save = await fetchValid(r.sessionId);
        if (save) await repo.applyRemote(save, user.id);
      } catch {
        failed += 1;
      }
    }
    if (conflicts) this.#set({ conflicts: this.#snapshot.conflicts + conflicts });
    return failed;
  }

  async #push(backend: CloudBackend, local: SessionRecord, expected: number | null) {
    const outcome = await backend.pushSave(
      {
        sessionId: local.sessionId,
        version: local.version,
        updatedAt: local.updatedAt,
        deviceId: local.deviceId,
        summary: local.summary,
        saveData: local.saveData,
      },
      expected,
    );
    if (outcome === 'ok') await this.#o.repo.markUploaded(local.sessionId, local.version);
    else this.#again = true; // Changed meanwhile: the next pass sees it and keeps both.
  }

  // --- Account actions (explicit player actions) ---------------------------------------------

  /**
   * Creates an account. When the account is usable right away, this device's games join it
   * and the first backup starts. With email confirmation on, that happens at the first sign-in.
   */
  async signUp(email: string, password: string): Promise<SignUpResult> {
    const backend = await this.#backendNow();
    const result = await backend.signUp(email, password);
    if (result.user && !result.confirmEmail) await this.#linked(result.user);
    return result;
  }

  async signIn(email: string, password: string): Promise<CloudUser> {
    const backend = await this.#backendNow();
    const user = await backend.signIn(email, password);
    await this.#linked(user);
    return user;
  }

  /** Emails a link to choose a new password; it brings the player back to `redirectTo`. */
  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    await (await this.#backendNow()).requestPasswordReset(email, redirectTo);
  }

  /** Sets a new password for the signed-in account (after a password-reset link). */
  async updatePassword(password: string): Promise<void> {
    if (!this.#snapshot.user) throw new Error('Not signed in');
    await (await this.#backendNow()).updatePassword(password);
  }

  /**
   * The player opened a link from an account email (sign-up confirmation) on this device. The
   * cloud client picks the session up from the address; the player confirmed the account, so
   * this device's games join it, as with signing in. Returns the user, if the link was valid.
   */
  async completeEmailLink(): Promise<CloudUser | null> {
    if (!this.enabled) return null;
    const backend = await this.#backendNow();
    const user = await backend.getUser();
    if (user) await this.#linked(user);
    return user;
  }

  async #linked(user: CloudUser): Promise<void> {
    await this.#o.repo.linkAccount(user.id, user.email);
    this.#failures = 0;
    this.#set({ user, error: null, state: 'pending' });
    await this.#attach();
  }

  /** Signs out. Every game stays on this device; new games are anonymous until next sign-in. */
  async signOut(): Promise<void> {
    try {
      await (await this.#backendNow()).signOut();
    } finally {
      await this.#o.repo.unlinkAccount();
      if (this.#interval) clearInterval(this.#interval);
      this.#interval = null;
      this.#set({ user: null, state: 'signed-out', error: null });
    }
  }

  /** Deletes the account and its cloud data. The games on this device are kept, anonymous. */
  async deleteAccount(): Promise<void> {
    const user = this.#snapshot.user;
    if (!user) throw new Error('Not signed in');
    await (await this.#backendNow()).deleteAccount();
    await this.#o.repo.releaseAccount(user.id);
    if (this.#interval) clearInterval(this.#interval);
    this.#interval = null;
    this.#set({ user: null, state: 'signed-out', error: null, lastSyncedAt: null });
  }
}
