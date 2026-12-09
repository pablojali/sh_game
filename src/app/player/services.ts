import { cloudConfig } from '@/app/cloud/config';
import { browserConnectivity, type Connectivity } from '@/app/cloud/connectivity';
import { SyncService } from '@/app/cloud/SyncService';
import { GameStore } from '@/app/game/GameStore';
import {
  deferredStore,
  openBrowserStore,
  readLegacyIndexedDbSave,
  readLegacyLocalStorageSave,
} from '@/app/persistence/documentStore';
import { SessionSaves } from '@/app/persistence/gameSaves';
import { PlayerRepository } from '@/app/persistence/PlayerRepository';
import { summarizeRaw } from '@/app/persistence/summary';
import { defaultContent } from '@/data/content';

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

async function readLegacySave(kind: string): Promise<string | null> {
  try {
    if (kind === 'indexeddb') return await readLegacyIndexedDbSave();
    if (kind === 'localstorage') return readLegacyLocalStorageSave();
  } catch {
    // Nothing to import.
  }
  return null;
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

export function createPlayerServices(): PlayerServices {
  const store = deferredStore(openBrowserStore());
  const repo = new PlayerRepository(store);
  const saves = new SessionSaves(repo);
  const game = new GameStore(defaultContent, saves);
  const connectivity = browserConnectivity();
  const config = cloudConfig();
  const sync = new SyncService({
    repo,
    connectivity,
    loadBackend: config
      ? async () => (await import('@/app/cloud/supabaseBackend')).createSupabaseBackend(config)
      : null,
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
        await repo.migrateLegacy(await readLegacySave(store.kind), summarizeRaw);
        await game.init();
        // Ask the browser not to evict the saves under storage pressure (best effort).
        void navigator.storage?.persist?.().catch(() => false);
        await sync.start();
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
