import { afterEach, describe, expect, it } from 'vitest';
import { defaultContent } from '../../data/content.ts';
import { GameStore } from '../game/GameStore.ts';
import { createMemoryStore } from '../persistence/documentStore.ts';
import { SessionSaves } from '../persistence/gameSaves.ts';
import { PlayerRepository } from '../persistence/PlayerRepository.ts';
import { manualConnectivity } from './connectivity.ts';
import { SyncService } from './SyncService.ts';
import { followRemoteChanges, isAuthCallback, isPasswordRecovery } from '../player/services.ts';
import { FakeCloud } from './testing/fakeCloud.ts';

const services: SyncService[] = [];
afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

/** One phone or browser: its own storage, game store and sync, sharing the fake cloud. */
function device(cloud: FakeCloud, online = true, hasStoredSession = () => false) {
  const repo = new PlayerRepository(createMemoryStore());
  const saves = new SessionSaves(repo);
  const game = new GameStore(defaultContent, saves);
  followRemoteChanges(repo, saves, game);
  const net = manualConnectivity(online);
  const backend = cloud.device();
  const sync = new SyncService({
    repo,
    connectivity: net,
    loadBackend: async () => backend,
    hasStoredSession,
    debounceMs: 1_000_000, // Tests call syncNow themselves.
    intervalMs: 1_000_000,
  });
  services.push(sync);
  return { repo, saves, game, net, sync, backend };
}

async function play(game: GameStore, days: number) {
  for (let i = 0; i < days; i++) game.stepDay();
  await game.save();
}

const day = (game: GameStore) => Math.floor(game.getSnapshot().game!.tick / 24) + 1;

/** Runs sync passes until nothing is pending (or gives up). */
async function settle(sync: SyncService) {
  for (let i = 0; i < 5; i++) {
    await sync.syncNow();
    if (sync.getSnapshot().state === 'synced') return;
  }
}

describe('Anonymous play', () => {
  it('never touches the cloud, and needs no account', async () => {
    const cloud = new FakeCloud();
    let loaded = false;
    const repo = new PlayerRepository(createMemoryStore());
    const sync = new SyncService({
      repo,
      connectivity: manualConnectivity(true),
      loadBackend: async () => {
        loaded = true;
        return cloud.device();
      },
    });
    services.push(sync);
    const game = new GameStore(defaultContent, new SessionSaves(repo));
    await game.init();
    await sync.start();
    game.startNewGame(1, []);
    await play(game, 3);
    await sync.syncNow();
    expect(loaded).toBe(false);
    expect(sync.getSnapshot().state).toBe('signed-out');
    expect((await repo.listSessions())[0]?.syncStatus).toBe('local');
  });

  it('works the same when this build has no cloud at all', async () => {
    const repo = new PlayerRepository(createMemoryStore());
    const sync = new SyncService({
      repo,
      connectivity: manualConnectivity(false),
      loadBackend: null,
    });
    await sync.start();
    expect(sync.getSnapshot().state).toBe('disabled');
  });
});

describe('Creating an account', () => {
  it('keeps every local game and backs them all up', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.game.init();
    await a.sync.start();
    a.game.startNewGame(1, []);
    await play(a.game, 5);
    a.game.startNewGame(2, []);
    await play(a.game, 2);
    const before = await a.repo.listSessions();

    await a.sync.signUp('p@example.com', 'correct horse battery');
    await settle(a.sync);

    const after = await a.repo.listSessions();
    expect(after.map((s) => s.saveData).sort()).toEqual(before.map((s) => s.saveData).sort());
    expect(after.every((s) => s.syncStatus === 'synced')).toBe(true);
    expect(cloud.saves.size).toBe(2);
    expect([...cloud.saves.values()].every((s) => s.userId === a.backend.signedIn?.id)).toBe(true);
    expect(cloud.stats.get(a.backend.signedIn!.id)?.gamesStarted).toBe(2);
  });
});

describe('Several devices', () => {
  it('a second device gets the progress, continues it, and the first one sees that', async () => {
    const cloud = new FakeCloud();
    const phone = device(cloud);
    await phone.game.init();
    await phone.sync.start();
    phone.game.startNewGame(7, []);
    await play(phone.game, 4);
    await phone.sync.signUp('p@example.com', 'correct horse battery');
    await settle(phone.sync);

    const laptop = device(cloud);
    await laptop.game.init();
    await laptop.sync.start();
    await laptop.sync.signIn('p@example.com', 'correct horse battery');
    await settle(laptop.sync);
    const [onLaptop] = await laptop.repo.listSessions();
    expect(onLaptop?.saveData).toBe((await phone.repo.listSessions())[0]?.saveData);

    // Continue on the laptop.
    await laptop.repo.setCurrent(onLaptop!.sessionId);
    await laptop.game.reload();
    expect(laptop.game.getSnapshot().game?.tick).toBe(phone.game.getSnapshot().game?.tick);
    await play(laptop.game, 3);
    await settle(laptop.sync);

    // Back on the phone, idle: it picks up the laptop's progress.
    await settle(phone.sync);
    await new Promise((r) => setTimeout(r, 0));
    expect(phone.game.getSnapshot().game?.tick).toBe(laptop.game.getSnapshot().game?.tick);
    expect(await phone.repo.listSessions()).toHaveLength(1);
  });

  it('queues changes made offline and uploads them when the network returns', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.game.init();
    await a.sync.start();
    await a.sync.signUp('p@example.com', 'correct horse battery');
    a.game.startNewGame(3, []);
    await play(a.game, 1);
    await settle(a.sync);

    a.net.set(false);
    await play(a.game, 6);
    await a.sync.syncNow();
    expect(a.sync.getSnapshot().state).toBe('offline');
    const [pending] = await a.repo.listSessions();
    expect(pending?.syncStatus).toBe('pending');
    expect(cloud.saves.get(pending!.sessionId)?.version).toBeLessThan(pending!.version);

    a.net.set(true);
    await settle(a.sync);
    const [synced] = await a.repo.listSessions();
    expect(synced?.syncStatus).toBe('synced');
    expect(cloud.saves.get(synced!.sessionId)?.saveData).toBe(synced?.saveData);
  });

  it('keeps both versions when two devices changed the same game', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    const b = device(cloud);
    for (const d of [a, b]) {
      await d.game.init();
      await d.sync.start();
    }
    a.game.startNewGame(9, []);
    await play(a.game, 2);
    await a.sync.signUp('p@example.com', 'correct horse battery');
    await settle(a.sync);
    await b.sync.signIn('p@example.com', 'correct horse battery');
    await settle(b.sync);
    const id = (await b.repo.listSessions())[0]!.sessionId;
    await b.repo.setCurrent(id);
    await b.game.reload();

    // Both play offline, then come back.
    a.net.set(false);
    b.net.set(false);
    await play(a.game, 5);
    await play(b.game, 1);
    const aData = (await a.repo.getSession(id))!.saveData;
    const bData = (await b.repo.getSession(id))!.saveData;
    a.net.set(true);
    await settle(a.sync);
    b.net.set(true);
    await settle(b.sync);
    await settle(a.sync);

    const onB = await b.repo.listSessions();
    expect(onB).toHaveLength(2);
    expect(onB.map((s) => s.saveData).sort()).toEqual([aData, bData].sort());
    expect(onB.find((s) => s.sessionId === id)?.saveData).toBe(aData);
    expect(onB.find((s) => s.conflictOf === id)?.saveData).toBe(bData);
    // The game on screen on B is still B's own, now saved under the copy.
    expect(b.saves.sessionId).toBe(onB.find((s) => s.conflictOf === id)?.sessionId);
    expect(b.sync.getSnapshot().conflicts).toBe(1);
    // Both copies reach the cloud and the first device.
    expect(cloud.saves.size).toBe(2);
    expect((await a.repo.listSessions()).map((s) => s.saveData).sort()).toEqual(
      [aData, bData].sort(),
    );
  });

  it('never replaces local progress with an older cloud copy', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.game.init();
    await a.sync.start();
    await a.sync.signUp('p@example.com', 'correct horse battery');
    a.game.startNewGame(4, []);
    await play(a.game, 10);
    await settle(a.sync);
    const [s] = await a.repo.listSessions();
    // The cloud somehow holds an older version.
    const row = cloud.saves.get(s!.sessionId)!;
    cloud.saves.set(s!.sessionId, { ...row, version: 1, saveData: 'old' });
    await play(a.game, 1);
    await settle(a.sync);
    const local = await a.repo.getSession(s!.sessionId);
    expect(local?.saveData).not.toBe('old');
    expect(local?.summary.day).toBe(day(a.game));
  });
});

describe('Failures', () => {
  it('a failing cloud never loses or blocks local progress', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.game.init();
    await a.sync.start();
    await a.sync.signUp('p@example.com', 'correct horse battery');
    a.game.startNewGame(5, []);
    cloud.down = true;
    await play(a.game, 8);
    await a.sync.syncNow();
    expect(a.sync.getSnapshot().state).toBe('error');
    const [s] = await a.repo.listSessions();
    expect(s?.summary.day).toBe(day(a.game));
    // Playing goes on regardless.
    await play(a.game, 1);
    expect((await a.repo.listSessions())[0]?.summary.day).toBe(day(a.game));
    expect(day(a.game)).toBeGreaterThan(s!.summary.day);

    cloud.down = false;
    await settle(a.sync);
    expect(a.sync.getSnapshot().state).toBe('synced');
    expect(cloud.saves.get(s!.sessionId)?.saveData).toBe(
      (await a.repo.getSession(s!.sessionId))?.saveData,
    );
  });

  it('does not bring a damaged cloud copy onto the device', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.sync.start();
    await a.sync.signUp('p@example.com', 'correct horse battery');
    cloud.saves.set('11111111-1111-4111-8111-111111111111', {
      sessionId: '11111111-1111-4111-8111-111111111111',
      userId: a.backend.signedIn!.id,
      version: 3,
      updatedAt: '2026-01-01T00:00:00Z',
      deviceId: 'x',
      summary: {
        scenarioId: 'earthquake',
        difficulty: 1,
        status: 'running',
        day: 1,
        health: 100,
        trips: 0,
      },
      saveData: '{"not a save',
    });
    await settle(a.sync);
    expect(await a.repo.listSessions()).toHaveLength(0);
  });

  it('deleting the account removes the cloud data and keeps the games here', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud);
    await a.game.init();
    await a.sync.start();
    a.game.startNewGame(6, []);
    await play(a.game, 2);
    await a.sync.signUp('p@example.com', 'correct horse battery');
    await settle(a.sync);
    await a.sync.deleteAccount();
    expect(cloud.saves.size).toBe(0);
    expect(cloud.users.size).toBe(0);
    const [s] = await a.repo.listSessions();
    expect(s).toMatchObject({ ownerId: null, syncStatus: 'local' });
    expect(a.sync.getSnapshot().state).toBe('signed-out');
  });
});

describe('Forgotten password', () => {
  it('emails a reset link, then the new password works and the old one does not', async () => {
    const cloud = new FakeCloud();
    const pc = device(cloud);
    await pc.sync.start();
    await pc.sync.signUp('p@example.com', 'old password 1');
    await pc.sync.signOut();

    const phone = device(cloud);
    await phone.sync.start();
    await phone.sync.requestPasswordReset('p@example.com', 'https://game.test/account?reset=1');
    expect(cloud.resetRequests).toEqual([
      { email: 'p@example.com', redirectTo: 'https://game.test/account?reset=1' },
    ]);

    // The link signs the player in; then they choose a new password.
    await phone.sync.signIn('p@example.com', 'old password 1');
    await phone.sync.updatePassword('new password 2');
    await phone.sync.signOut();
    await expect(phone.sync.signIn('p@example.com', 'old password 1')).rejects.toThrow();
    await expect(phone.sync.signIn('p@example.com', 'new password 2')).resolves.toMatchObject({
      email: 'p@example.com',
    });
  });

  it('needs a signed-in account to change the password', async () => {
    const a = device(new FakeCloud());
    await a.sync.start();
    await expect(a.sync.updatePassword('whatever 123')).rejects.toThrow('Not signed in');
  });

  it('recognises the address of a reset link', () => {
    expect(
      isPasswordRecovery({ hash: '#access_token=x&refresh_token=y&type=recovery', search: '' }),
    ).toBe(true);
    expect(isPasswordRecovery({ hash: '', search: '?reset=1&code=abc' })).toBe(true);
    expect(
      isPasswordRecovery({ hash: '#access_token=x&refresh_token=y&type=signup', search: '' }),
    ).toBe(false);
  });
});

describe('Confirmation link opened on another device', () => {
  it('recognises the address Supabase sends back', () => {
    expect(
      isAuthCallback({ hash: '#access_token=x&refresh_token=y&type=signup', search: '' }),
    ).toBe(true);
    expect(isAuthCallback({ hash: '', search: '?code=abc' })).toBe(true);
    expect(isAuthCallback({ hash: '#error_description=Email+link+is+invalid', search: '' })).toBe(
      true,
    );
    expect(isAuthCallback({ hash: '', search: '' })).toBe(false);
    expect(isAuthCallback({ hash: '#log', search: '?scenario=earthquake' })).toBe(false);
  });

  it('signs in from the link and backs up that device’s games', async () => {
    const cloud = new FakeCloud();
    const pc = device(cloud);
    await pc.sync.start();
    await pc.sync.signUp('p@example.com', 'correct horse battery');
    // The phone opens the email link: the client now holds that user's session.
    const phone = device(cloud);
    await phone.game.init();
    await phone.sync.start();
    phone.game.startNewGame(2, []);
    await play(phone.game, 2);
    phone.backend.signedIn = cloud.users.get('p@example.com')!.user;
    const user = await phone.sync.completeEmailLink();
    expect(user?.email).toBe('p@example.com');
    await settle(phone.sync);
    expect(cloud.saves.size).toBe(1);
    expect((await phone.repo.getPlayer()).accountId).toBe(user?.id);
  });

  it('does nothing with an invalid or expired link', async () => {
    const phone = device(new FakeCloud());
    await phone.sync.start();
    expect(await phone.sync.completeEmailLink()).toBeNull();
    expect((await phone.repo.getPlayer()).accountId).toBeNull();
  });
});

describe('Signed in on this browser, but this copy of the games was never linked', () => {
  it('links them at start and backs them up', async () => {
    const cloud = new FakeCloud();
    const signup = device(cloud);
    await signup.sync.start();
    await signup.sync.signUp('p@example.com', 'correct horse battery');
    // Same browser, another copy of the player data (e.g. one that stayed in IndexedDB).
    const pc = device(cloud, true, () => true);
    await pc.game.init();
    pc.game.startNewGame(4, []);
    await play(pc.game, 41);
    pc.backend.signedIn = cloud.users.get('p@example.com')!.user;
    await pc.sync.start();
    await settle(pc.sync);
    expect((await pc.repo.getPlayer()).accountId).toBe(pc.backend.signedIn.id);
    const [saved] = [...cloud.saves.values()];
    expect(saved?.summary.day).toBe(day(pc.game));
  });

  it('stays anonymous when the browser holds no signed-in session', async () => {
    const cloud = new FakeCloud();
    const pc = device(cloud, true, () => false);
    await pc.game.init();
    pc.game.startNewGame(4, []);
    await play(pc.game, 2);
    await pc.sync.start();
    expect(pc.sync.getSnapshot().state).toBe('signed-out');
    expect(cloud.saves.size).toBe(0);
  });
});
