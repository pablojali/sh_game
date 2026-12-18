import { AUTH_STORAGE_KEY, cloudConfig } from '@/app/cloud/config';
import { browserConnectivity, type Connectivity } from '@/app/cloud/connectivity';
import { SyncService } from '@/app/cloud/SyncService';
import { Billing } from '@/app/billing/Billing';
import { getLocale } from '@/i18n/i18n';
import { billingConfig } from '@/app/billing/config';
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
import { contentFor } from '@/data/content';
import { profileOfSave } from '@/app/analytics/profile';
import { httpAccount, httpSend, storedSignIn, Telemetry, TICK_MS } from '@/app/analytics/telemetry';

/** Everything about the player outside the engine: local data, the game store and the cloud. */
export interface PlayerServices {
  repo: PlayerRepository;
  saves: SessionSaves;
  game: GameStore;
  sync: SyncService;
  /** What the player bought, and buying it. */
  billing: Billing;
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

/** The link of a password-reset email (it asks for a new password once signed in). */
export function isPasswordRecovery(location: { hash: string; search: string }): boolean {
  return /(^|[#&?])type=recovery\b/.test(location.hash) || /[?&]reset=1\b/.test(location.search);
}

/** The public web game: where email links lead, also from the Android app (no web address). */
export const WEB_GAME_URL = 'https://play-sheltersurvival.deuxdrapeaux.eu';

/** Where a password-reset email brings the player back: the account page of this web game. */
export function passwordResetRedirect(): string {
  const native = 'Capacitor' in window || !/^https?:$/.test(window.location.protocol);
  const local = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  const origin = native || (local && !import.meta.env.DEV) ? WEB_GAME_URL : window.location.origin;
  return `${origin}/account?reset=1`;
}

/** Opens the account page without reloading (the router follows history changes). */
function showAccountPage(recovery: boolean): void {
  window.history.replaceState(null, '', recovery ? '/account?reset=1' : '/account?confirmed=1');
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
  const game = new GameStore(contentFor, saves);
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

  const billingCfg = billingConfig();
  const native = 'Capacitor' in window;
  const billing = new Billing({
    config: billingCfg,
    native,
    backend: () => sync.backend(),
    platform: async () =>
      native
        ? (await import('@/app/billing/googlePlay')).googlePlay(billingCfg.playProductId)
        : billingCfg.paddle
          ? (await import('@/app/billing/paddle')).paddle(billingCfg.paddle, getLocale())
          : Promise.reject(new Error('Payments are not available in this version')),
    storage: hasLocalStorageStore() ? window.localStorage : null,
  });
  sync.subscribe(() => void billing.setUser(sync.getSnapshot().user));

  let started: Promise<void> | null = null;
  return {
    repo,
    saves,
    game,
    sync,
    billing,
    connectivity,
    start() {
      // Read before anything loads the cloud client, which clears the tokens from the address.
      const callback = isAuthCallback(window.location);
      const recovery = callback && isPasswordRecovery(window.location);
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
        if (callback) {
          const user = await sync.completeEmailLink().catch(() => null);
          if (user) showAccountPage(recovery);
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
