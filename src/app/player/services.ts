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
        void sync.start();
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
