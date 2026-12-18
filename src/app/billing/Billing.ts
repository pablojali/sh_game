import type { CloudBackend, CloudUser } from '@/app/cloud/types';
import { isLocked, storeOf, type BillingConfig } from './config';
import { PurchaseCancelled, type PaymentPlatform } from './platform';

export interface BillingSnapshot {
  /** The signed-in account owns the full game. */
  owned: boolean;
  /** A purchase or a restore is under way. */
  busy: boolean;
  /** The last purchase or restore failed: what went wrong. */
  error: string | null;
  /** How this copy of the game takes payments (null: it does not sell anything). */
  store: 'google_play' | 'paddle' | null;
}

export interface BillingOptions {
  config: BillingConfig;
  native: boolean;
  backend: () => Promise<CloudBackend>;
  /** Loaded on first purchase, so the store's code is not in every start. */
  platform: () => Promise<PaymentPlatform>;
  /** Remembers ownership per account, so a paid game opens offline. */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Waits between checks for Paddle's webhook (tests pass a no-op). */
  wait?: (ms: number) => Promise<void>;
}

const cacheKey = (userId: string) => `shelter-full-game:${userId}`;

/** What the player has bought, and buying it. React subscribes via useSyncExternalStore. */
export class Billing {
  #o: BillingOptions;
  #user: CloudUser | null = null;
  #snapshot: BillingSnapshot;
  #listeners = new Set<() => void>();

  constructor(options: BillingOptions) {
    this.#o = options;
    this.#snapshot = {
      owned: false,
      busy: false,
      error: null,
      store: storeOf(options.config, options.native),
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): BillingSnapshot => this.#snapshot;

  #set(patch: Partial<BillingSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const l of this.#listeners) l();
  }

  /** Whether this disaster needs the full game, for this player. */
  locked(scenarioId: string): boolean {
    return isLocked(this.#o.config, scenarioId, this.#snapshot.owned);
  }

  /** The signed-in account changed (or was restored at start): read what it owns. */
  async setUser(user: CloudUser | null): Promise<void> {
    if (user?.id === this.#user?.id) return;
    this.#user = user;
    const cached = user ? this.#o.storage?.getItem(cacheKey(user.id)) === '1' : false;
    this.#set({ owned: cached, error: null });
    if (user && this.#o.config.live) await this.refresh().catch(() => undefined);
  }

  /** Asks the server what the account owns. */
  async refresh(): Promise<boolean> {
    const user = this.#user;
    if (!user) return false;
    const owned = await (await this.#o.backend()).ownsFullGame();
    if (this.#user?.id !== user.id) return false;
    this.#o.storage?.setItem(cacheKey(user.id), owned ? '1' : '0');
    this.#set({ owned });
    return owned;
  }

  /** Buys the full game for the signed-in account. Resolves true once it is unlocked. */
  async buy(): Promise<boolean> {
    const user = this.#user;
    if (!user || !this.#snapshot.store || this.#snapshot.busy) return false;
    this.#set({ busy: true, error: null });
    try {
      const token = await (await this.#o.platform()).buy(user);
      if (token)
        await (await this.#o.backend()).verifyPlayPurchase(token, this.#o.config.playProductId);
      // Paddle tells the server on its own, a moment after the checkout: wait for it.
      const wait = this.#o.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
      for (let i = 0; i < 10; i++) {
        if (await this.refresh()) return true;
        await wait(1500);
      }
      this.#set({ error: 'pending' });
      return false;
    } catch (e) {
      if (!(e instanceof PurchaseCancelled))
        this.#set({ error: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      this.#set({ busy: false });
    }
  }

  /** Looks again for purchases: Play's on this phone, and the account's on the server. */
  async restore(): Promise<boolean> {
    if (!this.#user || this.#snapshot.busy) return false;
    this.#set({ busy: true, error: null });
    try {
      if (this.#snapshot.store === 'google_play') {
        const backend = await this.#o.backend();
        for (const token of await (await this.#o.platform()).previousTokens())
          await backend
            .verifyPlayPurchase(token, this.#o.config.playProductId)
            .catch(() => undefined);
      }
      return await this.refresh();
    } catch (e) {
      this.#set({ error: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      this.#set({ busy: false });
    }
  }
}
