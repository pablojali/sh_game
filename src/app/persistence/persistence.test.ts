import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { defaultContent } from '../../data/content.ts';
import { advance, createGame, serializeGame } from '../../engine/index.ts';
import {
  createIndexedDbStore,
  createLocalStorageStore,
  createMemoryStore,
  DB_NAME,
  hasLocalStorageStore,
  openPlayerDatabase,
  readLegacyIndexedDbSave,
  type DocumentStore,
} from './documentStore.ts';
import { SessionSaves } from './gameSaves.ts';
import { PlayerRepository } from './PlayerRepository.ts';
import { sameGame, summarize, summarizeRaw } from './summary.ts';
import type { SessionSummary } from './types.ts';

const summary = (patch: Partial<SessionSummary> = {}): SessionSummary => ({
  scenarioId: 'earthquake',
  difficulty: 1,
  status: 'running',
  day: 1,
  health: 100,
  trips: 0,
  ...patch,
});

function save(seed: number, hours = 0): string {
  const g = advance(
    createGame({ seed, purchased: [] }, defaultContent),
    hours,
    defaultContent,
  ).state;
  return serializeGame(g, '2026-01-01T00:00:00.000Z');
}

/** A localStorage stand-in for Node. */
function fakeLocalStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const stores: [string, () => DocumentStore][] = [
  ['IndexedDB', () => createIndexedDbStore(new IDBFactory())],
  ['localStorage', () => createLocalStorageStore(fakeLocalStorage())],
  ['memory', () => createMemoryStore()],
];

describe.each(stores)('Document store (%s)', (_name, make) => {
  it('commits all writes of a transaction together', async () => {
    const store = make();
    await store.transact('write', async (tx) => {
      await tx.put('meta', 'a', 1);
      await tx.put('sessions', 'x', { n: 1 });
    });
    expect(await store.transact('read', (tx) => tx.get('meta', 'a'))).toBe(1);
    expect(await store.transact('read', (tx) => tx.all('sessions'))).toEqual([{ n: 1 }]);
  });

  it('commits nothing when a transaction fails halfway', async () => {
    const store = make();
    await store.transact('write', (tx) => tx.put('meta', 'a', 'before'));
    await expect(
      store.transact('write', async (tx) => {
        await tx.put('meta', 'a', 'after');
        await tx.put('meta', 'b', 'new');
        throw new Error('crash in the middle of a save');
      }),
    ).rejects.toThrow('crash');
    expect(await store.transact('read', (tx) => tx.get('meta', 'a'))).toBe('before');
    expect(await store.transact('read', (tx) => tx.get('meta', 'b'))).toBeUndefined();
  });
});

describe('Player repository', () => {
  it('creates one local player with a UUID, and keeps it', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const a = await repo.getPlayer();
    const b = await repo.getPlayer();
    expect(a.playerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.deviceId).not.toBe(a.playerId);
    expect(b).toEqual(a);
    expect(a.accountId).toBeNull();
  });

  it('versions every save and keeps the previous one as a backup', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const first = await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'v1',
      summary: summary(),
    });
    const second = await repo.saveGame({
      sessionId: first.sessionId,
      expectedVersion: first.version,
      data: 'v2',
      summary: summary({ day: 2 }),
    });
    const s = await repo.getSession(first.sessionId);
    expect(second).toEqual({ sessionId: first.sessionId, version: 2, forked: false });
    expect(s).toMatchObject({ saveData: 'v2', backupData: 'v1', version: 2, syncStatus: 'local' });
    expect(s?.updatedAt).toBeTruthy();
  });

  it('never overwrites a session changed by someone else: the save goes to a copy', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const a = await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'mine',
      summary: summary(),
    });
    // Another writer moves the session on.
    await repo.saveGame({
      sessionId: a.sessionId,
      expectedVersion: 1,
      data: 'theirs',
      summary: summary(),
    });
    const stale = await repo.saveGame({
      sessionId: a.sessionId,
      expectedVersion: 1,
      data: 'mine, later',
      summary: summary(),
    });
    expect(stale.forked).toBe(true);
    expect((await repo.getSession(a.sessionId))?.saveData).toBe('theirs');
    const copy = await repo.getSession(stale.sessionId);
    expect(copy).toMatchObject({ saveData: 'mine, later', conflictOf: a.sessionId });
  });

  it('imports the save of older versions once, without deleting it', async () => {
    const factory = new IDBFactory();
    const legacy = save(11, 30);
    // Version 1 of the database: just the single slot.
    await new Promise<void>((resolve, reject) => {
      const open = factory.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('saves');
      open.onsuccess = () => {
        const t = open.result.transaction('saves', 'readwrite');
        t.objectStore('saves').put(legacy, 'current');
        t.oncomplete = () => {
          open.result.close();
          resolve();
        };
      };
      open.onerror = () => reject(open.error);
    });
    const repo = new PlayerRepository(createIndexedDbStore(factory));
    const raw = await readLegacyIndexedDbSave(factory);
    const id = await repo.migrateLegacy(raw, summarizeRaw);
    expect(id).toBeTruthy();
    expect(await repo.currentSessionId()).toBe(id);
    expect((await repo.getSession(id!))?.saveData).toBe(legacy);
    expect((await repo.getSession(id!))?.summary.day).toBe(2);
    expect(await repo.migrateLegacy(raw, summarizeRaw)).toBeNull();
    expect(await repo.listSessions()).toHaveLength(1);
    expect(await readLegacyIndexedDbSave(factory)).toBe(legacy);
  });

  it('tries an old save again when it could not be read or understood', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const legacy = save(11, 30);
    expect(await repo.migrateLegacy(undefined, summarizeRaw)).toBeNull();
    expect(await repo.migrateLegacy(legacy, () => null)).toBeNull();
    const id = await repo.migrateLegacy(legacy, summarizeRaw, sameGame);
    expect(id).toBeTruthy();
    expect(await repo.listSessions()).toHaveLength(1);
  });

  it('does not import an old save twice, nor take the place of the game being played', async () => {
    const later = save(11, 60);
    const playing = async () => {
      const repo = new PlayerRepository(createMemoryStore());
      const played = await repo.saveGame({
        sessionId: null,
        expectedVersion: null,
        data: later,
        summary: summarizeRaw(later)!,
      });
      return { repo, played };
    };
    const same = await playing();
    expect(await same.repo.migrateLegacy(save(11, 30), summarizeRaw, sameGame)).toBeNull();
    expect(await same.repo.listSessions()).toHaveLength(1);

    const other = await playing();
    const id = await other.repo.migrateLegacy(save(12, 30), summarizeRaw, sameGame);
    expect(id).toBeTruthy();
    expect(await other.repo.currentSessionId()).toBe(other.played.sessionId);
  });

  it('waits for an upgrade blocked by a tab of an older version, then opens', async () => {
    const factory = new IDBFactory();
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = factory.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('saves');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    let blocked = false;
    let opened = false;
    const opening = openPlayerDatabase(factory, () => (blocked = true)).then((db) => {
      opened = true;
      return db;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(blocked).toBe(true);
    expect(opened).toBe(false);
    old.close();
    const db = await opening;
    expect([...db.objectStoreNames].sort()).toEqual(['meta', 'saves', 'sessions']);
    db.close();
  });

  it('takes in the games kept in the localStorage fallback, with the account link', async () => {
    const storage = fakeLocalStorage();
    const fallback = new PlayerRepository(createLocalStorageStore(storage));
    const g = await fallback.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: save(5, 30),
      summary: summary({ day: 2 }),
    });
    await fallback.linkAccount('user-1', 'p@example.com');
    expect(hasLocalStorageStore(storage)).toBe(true);

    const repo = new PlayerRepository(createIndexedDbStore(new IDBFactory()));
    expect(await repo.absorb(createLocalStorageStore(storage))).toEqual([g.sessionId]);
    expect(await repo.getSession(g.sessionId)).toMatchObject({ ownerId: 'user-1', version: 1 });
    expect((await repo.getPlayer()).accountId).toBe('user-1');
    // Already there: nothing to take in again.
    expect(await repo.absorb(createLocalStorageStore(storage))).toEqual([]);
    expect(hasLocalStorageStore(fakeLocalStorage())).toBe(false);
  });

  it('survives closing and reopening the app (a new connection to the same database)', async () => {
    const factory = new IDBFactory();
    const g = advance(
      createGame({ seed: 3, purchased: [] }, defaultContent),
      50,
      defaultContent,
    ).state;
    const saves = new SessionSaves(new PlayerRepository(createIndexedDbStore(factory)));
    await saves.save(serializeGame(g, 'now'), summarize(g));
    const reopened = new SessionSaves(new PlayerRepository(createIndexedDbStore(factory)));
    const loaded = await reopened.load();
    expect(loaded?.data).toBe(serializeGame(g, 'now'));
  });

  it('links anonymous games to an account, leaving other accounts’ games alone', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const anon = await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'a',
      summary: summary(),
    });
    const adopted = await repo.linkAccount('user-1', 'a@example.com');
    expect(adopted).toBe(1);
    expect(await repo.getSession(anon.sessionId)).toMatchObject({
      ownerId: 'user-1',
      syncStatus: 'pending',
    });
    const player = await repo.getPlayer();
    expect(player).toMatchObject({ accountId: 'user-1', lastAccountEmail: 'a@example.com' });
    // New games while linked belong to the account.
    const next = await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'b',
      summary: summary(),
    });
    expect((await repo.getSession(next.sessionId))?.ownerId).toBe('user-1');
    // Signed out, then another account signs in: user-1's games are not handed over.
    await repo.unlinkAccount();
    expect(await repo.linkAccount('user-2', 'b@example.com')).toBe(0);
    expect((await repo.getSession(anon.sessionId))?.ownerId).toBe('user-1');
  });

  it('derives statistics and achievements from the games', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'a',
      summary: summary({ status: 'survived', day: 60, health: 90, trips: 2 }),
    });
    await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'b',
      summary: summary({ status: 'deceased', day: 12 }),
    });
    await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'c',
      summary: summary({ day: 3 }),
    });
    const stats = await repo.statistics();
    expect(stats).toMatchObject({
      gamesStarted: 3,
      survived: 1,
      died: 1,
      bestDay: 60,
      totalDays: 75,
      totalTrips: 2,
    });
    expect(stats.achievements).toEqual(['first-night', 'scavenger', 'survivor', 'unbroken']);
  });
});
