/**
 * The smallest storage the player data needs: a few named key/value stores with atomic
 * transactions. IndexedDB backs it on the web and in the Android (Capacitor) WebView; a
 * localStorage copy and an in-memory one are the fallbacks. Nothing here knows about games.
 */

export type StoreName = 'meta' | 'sessions';

export interface Tx {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  all<T>(store: StoreName): Promise<T[]>;
  put(store: StoreName, key: string, value: unknown): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
}

export interface DocumentStore {
  /**
   * Runs `fn` in one transaction: every write commits together or none does. `fn` must only
   * await the transaction's own calls (IndexedDB closes a transaction that waits on anything
   * else).
   */
  transact<T>(mode: 'read' | 'write', fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Where the data lives, for diagnostics ('pending' until a deferred store has opened). */
  readonly kind: 'indexeddb' | 'localstorage' | 'memory' | 'pending';
}

const STORES: StoreName[] = ['meta', 'sessions'];

// --- IndexedDB -----------------------------------------------------------------------------------

export const DB_NAME = 'shelter-survival';
/** v1 held the single legacy slot (`saves`/`current`); v2 adds the player stores. */
const DB_VERSION = 2;
export const LEGACY_STORE = 'saves';
export const LEGACY_KEY = 'current';

function promised<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export function openPlayerDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      // The legacy store is kept: migration copies from it and never deletes it.
      if (!db.objectStoreNames.contains(LEGACY_STORE)) db.createObjectStore(LEGACY_STORE);
      for (const name of STORES)
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('Could not open IndexedDB'));
    open.onblocked = () => reject(new Error('IndexedDB is blocked by another open tab'));
  });
}

export function createIndexedDbStore(factory: IDBFactory = indexedDB): DocumentStore {
  let db: Promise<IDBDatabase> | null = null;
  return {
    kind: 'indexeddb',
    async transact<T>(mode: 'read' | 'write', fn: (tx: Tx) => Promise<T>): Promise<T> {
      db ??= openPlayerDatabase(factory).catch((e: unknown) => {
        db = null;
        throw e;
      });
      const t = (await db).transaction(STORES, mode === 'write' ? 'readwrite' : 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error ?? new Error('IndexedDB transaction failed'));
        t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
      });
      const tx: Tx = {
        get: async <T>(s: StoreName, k: string) =>
          (await promised(t.objectStore(s).get(k))) as T | undefined,
        all: async <T>(s: StoreName) => (await promised(t.objectStore(s).getAll())) as T[],
        put: async (s, k, v) => {
          await promised(t.objectStore(s).put(v, k));
        },
        delete: async (s, k) => {
          await promised(t.objectStore(s).delete(k));
        },
      };
      let result: T;
      try {
        result = await fn(tx);
      } catch (error) {
        try {
          t.abort();
        } catch {
          // Already finished.
        }
        await done.catch(() => undefined);
        throw error;
      }
      await done;
      return result;
    },
  };
}

/** The single save of versions before 0.3 (IndexedDB `saves`/`current`), if any. Read-only. */
export async function readLegacyIndexedDbSave(
  factory: IDBFactory = indexedDB,
): Promise<string | null> {
  const db = await openPlayerDatabase(factory);
  try {
    const value = await promised(
      db.transaction(LEGACY_STORE, 'readonly').objectStore(LEGACY_STORE).get(LEGACY_KEY),
    );
    return typeof value === 'string' ? value : null;
  } finally {
    db.close();
  }
}

// --- Memory and localStorage ---------------------------------------------------------------------

type Maps = Record<StoreName, Map<string, string>>;

/**
 * Transactions run one at a time on a copy that replaces the data only when `fn` succeeds.
 * Values are stored as JSON, like IndexedDB's structured clone, so callers never share objects.
 */
function createMapStore(
  kind: 'memory' | 'localstorage',
  load: () => Maps,
  persist: (maps: Maps, changed: Set<string>) => void,
): DocumentStore {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    kind,
    transact<T>(mode: 'read' | 'write', fn: (tx: Tx) => Promise<T>): Promise<T> {
      const run = async () => {
        const maps = load();
        const work: Maps = { meta: new Map(maps.meta), sessions: new Map(maps.sessions) };
        const changed = new Set<string>();
        const tx: Tx = {
          get: async <V>(s: StoreName, k: string) => {
            const raw = work[s].get(k);
            return raw === undefined ? undefined : (JSON.parse(raw) as V);
          },
          all: async <V>(s: StoreName) => [...work[s].values()].map((raw) => JSON.parse(raw) as V),
          put: async (s, k, v) => {
            if (mode === 'read') throw new Error('Write in a read transaction');
            work[s].set(k, JSON.stringify(v));
            changed.add(`${s}\u0000${k}`);
          },
          delete: async (s, k) => {
            if (mode === 'read') throw new Error('Write in a read transaction');
            work[s].delete(k);
            changed.add(`${s}\u0000${k}`);
          },
        };
        const result = await fn(tx);
        if (changed.size > 0) persist(work, changed);
        return result;
      };
      const next = queue.then(run, run);
      queue = next.catch(() => undefined);
      return next;
    },
  };
}

export function createMemoryStore(): DocumentStore {
  let maps: Maps = { meta: new Map(), sessions: new Map() };
  return createMapStore(
    'memory',
    () => maps,
    (work) => {
      maps = work;
    },
  );
}

const LS_PREFIX = 'shelter-survival:';

/** For browsers without IndexedDB (some private modes). Writes are applied key by key. */
export function createLocalStorageStore(storage: Storage = localStorage): DocumentStore {
  const load = (): Maps => {
    const maps: Maps = { meta: new Map(), sessions: new Map() };
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(LS_PREFIX)) continue;
      const [store, ...rest] = key.slice(LS_PREFIX.length).split(':');
      if (store !== 'meta' && store !== 'sessions') continue;
      const value = storage.getItem(key);
      if (value !== null) maps[store].set(rest.join(':'), value);
    }
    return maps;
  };
  return createMapStore('localstorage', load, (work, changed) => {
    for (const id of changed) {
      const [store, key] = id.split('\u0000') as [StoreName, string];
      const value = work[store].get(key);
      const lsKey = `${LS_PREFIX}${store}:${key}`;
      if (value === undefined) storage.removeItem(lsKey);
      else storage.setItem(lsKey, value);
    }
  });
}

/** The legacy localStorage slot of versions before 0.3, if any. Read-only. */
export function readLegacyLocalStorageSave(storage: Storage = localStorage): string | null {
  return storage.getItem(`${DB_NAME}:${LEGACY_KEY}`);
}

/** IndexedDB when it opens; otherwise localStorage; otherwise memory (nothing survives a reload). */
export async function openBrowserStore(): Promise<DocumentStore> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const store = createIndexedDbStore();
      await store.transact('read', (tx) => tx.get('meta', 'player'));
      return store;
    } catch {
      // Some private modes refuse IndexedDB: fall through.
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${LS_PREFIX}probe`, '1');
      localStorage.removeItem(`${LS_PREFIX}probe`);
      return createLocalStorageStore();
    }
  } catch {
    // Storage disabled.
  }
  return createMemoryStore();
}

/** A store usable right away that opens the real one in the background. */
export function deferredStore(opening: Promise<DocumentStore>): DocumentStore {
  let opened: DocumentStore | null = null;
  const ready = opening.then((store) => (opened = store));
  return {
    get kind() {
      return opened?.kind ?? 'pending';
    },
    async transact(mode, fn) {
      return (await ready).transact(mode, fn);
    },
  };
}
