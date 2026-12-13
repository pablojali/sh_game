import { describe, expect, it } from 'vitest';
import type { SessionSummary } from '@/app/persistence/types';
import {
  type AccountLink,
  HEARTBEAT_MS,
  IDLE_MS,
  setStatisticsOff,
  storedSignIn,
  Telemetry,
  TICK_MS,
} from './telemetry';

class MemoryStorage implements Storage {
  #m = new Map<string, string>();
  get length() {
    return this.#m.size;
  }
  clear() {
    this.#m.clear();
  }
  getItem(k: string) {
    return this.#m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.#m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.#m.delete(k);
  }
  setItem(k: string, v: string) {
    this.#m.set(k, v);
  }
}

const summary = (status: SessionSummary['status'], day = 3): SessionSummary => ({
  scenarioId: 'earthquake',
  difficulty: 1,
  status,
  day,
  health: 80,
  trips: 0,
});

function setup() {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let now = 1_000_000;
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const t = new Telemetry({
    send: (fn, body) => calls.push({ fn, body }),
    local,
    session,
    now: () => now,
  });
  return { t, calls, local, session, tick: (ms: number) => (now += ms) };
}

describe('Play statistics', () => {
  it('counts a visit once per browser session, and knows a first visit', () => {
    const { t, calls, local } = setup();
    t.visit();
    t.visit();
    expect(calls).toEqual([
      {
        fn: 'track_visit',
        body: { p_first: true, p_age: 0, p_new_day: true, p_comeback: false },
      },
    ]);
    const again = new Telemetry({
      send: (fn, body) => calls.push({ fn, body }),
      local,
      session: new MemoryStorage(),
      now: () => 1_000_000,
    });
    again.visit();
    expect(calls.at(-1)?.body).toEqual({
      p_first: false,
      p_age: 0,
      p_new_day: false,
      p_comeback: false,
    });
  });

  it('knows how many days ago the first visit was, and the first time a player comes back', () => {
    const { calls, local } = setup();
    const visitOn = (day: number) =>
      new Telemetry({
        send: (fn, body) => calls.push({ fn, body }),
        local,
        session: new MemoryStorage(),
        now: () => day * 86_400_000 + 3_600_000,
      }).visit();
    visitOn(20_000);
    visitOn(20_001);
    expect(calls.at(-1)?.body).toEqual({
      p_first: false,
      p_age: 1,
      p_new_day: true,
      p_comeback: true,
    });
    visitOn(20_007);
    expect(calls.at(-1)?.body).toEqual({
      p_first: false,
      p_age: 7,
      p_new_day: true,
      p_comeback: false,
    });
  });

  it('reports a game when it starts, every minute while played, and when it ends', () => {
    const { t, calls, tick } = setup();
    t.saved('g1', summary('running', 1));
    t.tick();
    // The player keeps playing: a tap every tick.
    for (let i = 0; i < 3; i++) {
      tick(TICK_MS);
      t.active();
      t.tick();
    }
    expect(calls).toHaveLength(1);
    tick(TICK_MS);
    t.active();
    t.tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.body).toMatchObject({ p_status: 'running', p_played_seconds: 60 });
    // A change of status is reported at once.
    tick(1000);
    t.saved('g1', summary('deceased', 9));
    expect(calls.at(-1)).toEqual({
      fn: 'track_game',
      body: {
        p_id: 'g1',
        p_scenario: 'earthquake',
        p_status: 'deceased',
        p_day: 9,
        p_played_seconds: 60,
      },
    });
    expect(HEARTBEAT_MS).toBe(60_000);
  });

  it('does not count time away from the game as play, nor as playing now', () => {
    const { t, calls, tick } = setup();
    t.saved('g1', summary('running'));
    t.active();
    t.tick();
    // Ten minutes with the game open and nobody touching it.
    for (let i = 0; i < 40; i++) {
      tick(TICK_MS);
      t.tick();
    }
    // Heartbeats while it might still be play (the first IDLE_MS), then none.
    expect(calls).toHaveLength(1 + IDLE_MS / HEARTBEAT_MS);
    t.saved('g1', summary('abandoned'));
    expect(calls.at(-1)?.body).toMatchObject({
      p_status: 'abandoned',
      p_played_seconds: IDLE_MS / 1000,
    });
  });

  it('sends how the game is played along with it, when it can be read', () => {
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    const t = new Telemetry({
      send: (fn, body) => calls.push({ fn, body }),
      local: new MemoryStorage(),
      session: new MemoryStorage(),
      details: (data) => (data === 'save' ? { gender: 'female' } : null),
    });
    t.saved('g1', summary('running'), 'save');
    expect(calls[0]?.body).toMatchObject({ p_details: { gender: 'female' } });
    t.saved('g2', summary('running'), 'broken');
    expect(calls[1]?.body).not.toHaveProperty('p_details');
  });

  it('sends nothing once the player turns it off', () => {
    const { t, calls, local } = setup();
    setStatisticsOff(true, local);
    t.visit();
    t.saved('g1', summary('running'));
    expect(calls).toEqual([]);
  });
});

describe('Play statistics and the signed-in account', () => {
  function withAccount(excluded: boolean | null) {
    const claimed: string[][] = [];
    let user: string | null = null;
    const account: AccountLink = {
      userId: () => user,
      claim: async (ids) => {
        claimed.push(ids);
      },
      excluded: async () => excluded,
    };
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    const local = new MemoryStorage();
    const t = new Telemetry({
      send: (fn, body) => calls.push({ fn, body }),
      local,
      session: new MemoryStorage(),
      account,
    });
    return { t, calls, claimed, local, signIn: (id: string | null) => (user = id) };
  }

  it('links the games this device reported to the account that signs in', async () => {
    const { t, claimed, signIn } = withAccount(false);
    t.saved('game-1', summary('running'));
    t.saved('game-2', summary('deceased'));
    await t.checkAccount();
    expect(claimed).toEqual([]); // Signed out: nothing to link.
    signIn('user-1');
    await t.checkAccount();
    await t.checkAccount();
    expect(claimed).toEqual([['game-1', 'game-2']]); // Once per account.
  });

  it('stops sending on a device signed in to an account left out of the statistics', async () => {
    const { t, calls, signIn } = withAccount(true);
    t.saved('game-1', summary('running'));
    signIn('studio');
    await t.checkAccount();
    signIn(null);
    t.saved('game-1', summary('deceased'));
    t.saved('game-2', summary('running'));
    expect(calls.map((c) => c.body.p_status)).toEqual(['running']);
  });

  it('asks again later when it could not tell whether the account is left out', async () => {
    const { t, calls, signIn } = withAccount(null);
    signIn('user-1');
    await t.checkAccount();
    t.saved('game-1', summary('running'));
    expect(calls).toHaveLength(1);
  });

  it('reads the sign-in the cloud client keeps, unless it expired', () => {
    const local = new MemoryStorage();
    const now = 1_700_000_000_000;
    expect(storedSignIn(local, 'auth', now)).toBeNull();
    local.setItem(
      'auth',
      JSON.stringify({ access_token: 'tok', expires_at: now / 1000 + 3600, user: { id: 'u1' } }),
    );
    expect(storedSignIn(local, 'auth', now)).toEqual({ userId: 'u1', accessToken: 'tok' });
    expect(storedSignIn(local, 'auth', now + 3600_000)).toBeNull();
    local.setItem('auth', 'not json');
    expect(storedSignIn(local, 'auth', now)).toBeNull();
  });
});
