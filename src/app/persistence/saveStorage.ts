/**
 * Local save slot. Uses IndexedDB (one object store, one key) and falls back to localStorage
 * when IndexedDB is unavailable (e.g. some private browsing modes).
 * Stores the serialised save produced by the engine's SaveSerializer.
 */

export interface SaveStorage {
  load(): Promise<string | null>;
  save(data: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'shelter-survival';
const STORE = 'saves';
const SLOT = 'current';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('Could not open IndexedDB'));
  });
}

export function createIndexedDbStorage(): SaveStorage {
  let db: Promise<IDBDatabase> | null = null;
  const store = async (mode: IDBTransactionMode) => {
    db ??= openDatabase();
    return (await db).transaction(STORE, mode).objectStore(STORE);
  };
  return {
    async load() {
      const value = await request((await store('readonly')).get(SLOT));
      return typeof value === 'string' ? value : null;
    },
    async save(data) {
      await request((await store('readwrite')).put(data, SLOT));
    },
    async clear() {
      await request((await store('readwrite')).delete(SLOT));
    },
  };
}

export function createLocalStorageStorage(key = `${DB_NAME}:${SLOT}`): SaveStorage {
  return {
    load: async () => localStorage.getItem(key),
    save: async (data) => localStorage.setItem(key, data),
    clear: async () => localStorage.removeItem(key),
  };
}

export function createMemoryStorage(): SaveStorage {
  let value: string | null = null;
  return {
    load: async () => value,
    save: async (data) => {
      value = data;
    },
    clear: async () => {
      value = null;
    },
  };
}

export function createBrowserStorage(): SaveStorage {
  if (typeof indexedDB !== 'undefined') return createIndexedDbStorage();
  if (typeof localStorage !== 'undefined') return createLocalStorageStorage();
  return createMemoryStorage();
}
