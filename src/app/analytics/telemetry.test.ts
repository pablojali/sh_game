import { describe, expect, it } from 'vitest';
import type { SessionSummary } from '@/app/persistence/types';
import { HEARTBEAT_MS, setStatisticsOff, Telemetry } from './telemetry';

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
    expect(calls).toEqual([{ fn: 'track_visit', body: { p_first: true } }]);
    const again = new Telemetry({
      send: (fn, body) => calls.push({ fn, body }),
      local,
      session: new MemoryStorage(),
    });
    again.visit();
    expect(calls.at(-1)).toEqual({ fn: 'track_visit', body: { p_first: false } });
  });

  it('reports a game when it starts, every minute while played, and when it ends', () => {
    const { t, calls, tick } = setup();
    t.saved('g1', summary('running', 1));
    // Autosaves every 5 s: no report until a minute has passed.
    for (let i = 0; i < 11; i++) {
      tick(5000);
      t.saved('g1', summary('running', 2));
    }
    expect(calls).toHaveLength(1);
    tick(5000);
    t.saved('g1', summary('running', 2));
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
        p_played_seconds: 61,
      },
    });
    expect(HEARTBEAT_MS).toBe(60_000);
  });

  it('does not count time away from the game as play', () => {
    const { t, calls, tick } = setup();
    t.saved('g1', summary('running'));
    tick(10 * 60_000); // Ten minutes paused.
    t.saved('g1', summary('abandoned'));
    expect(calls.at(-1)?.body).toMatchObject({ p_status: 'abandoned', p_played_seconds: 0 });
  });

  it('sends nothing once the player turns it off', () => {
    const { t, calls, local } = setup();
    setStatisticsOff(true, local);
    t.visit();
    t.saved('g1', summary('running'));
    expect(calls).toEqual([]);
  });
});
