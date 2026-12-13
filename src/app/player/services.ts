import { AUTH_STORAGE_KEY, cloudConfig } from '@/app/cloud/config';
import { browserConnectivity, type Connectivity } from '@/app/cloud/connectivity';
import { SyncService } from '@/app/cloud/SyncService';
import { GameStore } from '@/app/game/GameStore';
import {
  createLocalStorageStore,
  deferredStore,
  hasLocalStorageStore,
  openBrowserStore,
  readLegacyIndexedDbSave,
  readLegacyLocalStorageSave,
} from '@/app/persistence/documentStore';
import { SessionSaves } from '@/app/persistence/gameSaves';
import { PlayerRepository } from '@/app/persistence/PlayerRepository';
import { sameGame, summarizeRaw } from '@/app/persistence/summary';
import { defaultContent } from '@/data/content';
import { profileOfSave } from '@/app/analytics/profile';
import { httpAccount, httpSend, storedSignIn, Telemetry, TICK_MS } from '@/app/analytics/telemetry';

/** Everything about the player outside the engine: local data, the game store and the cloud. */
export interface PlayerServices {
  repo: PlayerRepository;
  saves: SessionSaves;
  game: GameStore;
  sync: SyncService;
  connectivity: Connectivity;
  /** Opens storage, imports an old save once, loads the game, then starts the cloud (if used). */
  start(): Promise<void>;
  /** Plays another saved game. */
  openSession(sessionId: string): Promise<void>;
}

/** Supabase sends the session back in the address after an email link. */
export function isAuthCallback(location: { hash: string; search: string }): boolean {
  return (
    /(^|[#&?])(access_token|refresh_token|error_description)=/.test(
      `${location.hash}&${location.search}`,
    ) || /[?&]code=/.test(location.search)
  );
}

/** Opens the account page without reloading (the router follows history changes). */
function showAccountPage(): void {
  window.history.replaceState(null, '', '/account?confirmed=1');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** The save of older versions: null if there is none, undefined if it could not be read. */
async function readLegacySave(kind: string): Promise<string | null | undefined> {
  try {
    if (kind === 'indexeddb') return await readLegacyIndexedDbSave();
    if (kind === 'localstorage') return readLegacyLocalStorageSave();
    return null;
  } catch {
    return undefined; // Tried again on the next start.
  }
}

/**
 * Games kept in the localStorage fallback while IndexedDB could not open (before 0.3.1 a tab
 * with an older version open could cause that) join the IndexedDB stores.
 */
async function absorbFallback(repo: PlayerRepository, kind: string): Promise<void> {
  try {
    if (kind === 'indexeddb' && hasLocalStorageStore())
      await repo.absorb(createLocalStorageStore());
  } catch {
    // localStorage unavailable: nothing was kept there.
  }
}

/** The cloud client keeps the signed-in session in localStorage. */
function hasStoredSession(): boolean {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * A sync brought a newer version of the game on screen: show it, unless it is being played
 * (then the next save goes to a copy, and both are kept).
 */
export function followRemoteChanges(repo: PlayerRepository, saves: SessionSaves, game: GameStore) {
  return repo.onChange((ids) => {
    const id = saves.sessionId;
    if (!id || !ids.includes(id)) return;
    void repo.getSession(id).then((s) => {
      if (s && s.version !== saves.version) void game.reloadIfIdle();
    });
  });
}

/**
 * Play statistics (anonymous, or with the account when signed in): only from the public game
 * (not the dev server or the studio site), with the cloud configured, and never from an
 * automated browser.
 */
function createTelemetry(config: ReturnType<typeof cloudConfig>): Telemetry | null {
  if (!config || !import.meta.env.PROD || __STUDIO__) return null;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return null;
  const signIn = () => storedSignIn(globalThis.localStorage, AUTH_STORAGE_KEY);
  return new Telemetry({
    send: httpSend(config, signIn),
    account: httpAccount(config, signIn),
    local: globalThis.localStorage,
    session: globalThis.sessionStorage,
    visible: () => document.visibilityState === 'visible',
    details: profileOfSave,
  });
}

export function createPlayerServices(): PlayerServices {
  // Another tab still runs an older version: the storage upgrade waits until it is closed.
  let blocked = false;
  const store = deferredStore(
    openBrowserStore(() => {
      blocked = true;
      game.setStorageBlocked();
    }),
  );
  const repo = new PlayerRepository(store);
  const config = cloudConfig();
  const telemetry = createTelemetry(config);
  const saves = new SessionSaves(
    repo,
    telemetry ? (id, s, data) => telemetry.saved(id, s, data) : undefined,
  );
  const game = new GameStore(defaultContent, saves);
  if (blocked) game.setStorageBlocked();
  const connectivity = browserConnectivity();
  const sync = new SyncService({
    repo,
    connectivity,
    loadBackend: config
      ? async () => (await import('@/app/cloud/supabaseBackend')).createSupabaseBackend(config)
      : null,
    hasStoredSession,
  });

  followRemoteChanges(repo, saves, game);

  let started: Promise<void> | null = null;
  return {
    repo,
    saves,
    game,
    sync,
    connectivity,
    start() {
      started ??= (async () => {
        await repo.getPlayer();
        await absorbFallback(repo, store.kind);
        await repo.migrateLegacy(await readLegacySave(store.kind), summarizeRaw, sameGame);
        await game.init();
        if (telemetry) {
          telemetry.visit();
          for (const type of ['pointerdown', 'keydown', 'wheel'] as const)
            window.addEventListener(type, () => telemetry.active(), { passive: true });
          window.setInterval(() => telemetry.tick(), TICK_MS);
        }
        // Ask the browser not to evict the saves under storage pressure (best effort).
        void navigator.storage?.persist?.().catch(() => false);
        await sync.start();
        if (telemetry) void telemetry.checkAccount();
        // Back from an account email (confirmation link): finish signing in on this device.
        if (isAuthCallback(window.location)) {
          const user = await sync.completeEmailLink().catch(() => null);
          if (user) showAccountPage();
        }
      })();
      return started;
    },
    async openSession(sessionId) {
      await game.save();
      await repo.setCurrent(sessionId);
      await game.reload();
    },
  };
}
