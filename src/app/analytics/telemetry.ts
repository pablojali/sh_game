import type { SessionSummary } from '@/app/persistence/types';

/**
 * Play statistics for the Studio's Analysis page: how many visits, how many games, how many are
 * being played now, how they end and how long they last.
 *
 * Signed out, nothing personal is sent: no account, no player or device id, no address. Signed
 * in, visits and games are sent with the player's sign-in, so the studio sees which account
 * played each game (and the device links its earlier games to the account); an account the
 * studio left out of the statistics (its own players) stops this device sending anything. A visit is a bare
 * "someone opened the game", plus whether it is this browser's first time, how many days ago
 * that first time was and whether this is its first visit of the day (flags kept on the device;
 * no id leaves it), which is enough to measure how many players come back. A game is reported by
 * the random id the device gave it, with its scenario, status, survival day and the minutes the
 * player actively spent on it. The player can turn it off on the
 * account page. Only the public build sends anything (not the dev server or the studio site),
 * only with the cloud configured, and never from automated browsers.
 */

export interface TelemetryTarget {
  url: string;
  publishableKey: string;
}

/** Sends one call; failures are ignored (statistics never get in the way of playing). */
export type Send = (fn: 'track_visit' | 'track_game', body: Record<string, unknown>) => void;

/** The signed-in player as the cloud client keeps it on the device, if the sign-in is valid. */
export interface StoredSignIn {
  userId: string;
  accessToken: string;
}

/**
 * Reads the session the cloud client keeps in localStorage (under `key`). An expired or
 * almost expired one counts as signed out (the client refreshes it on its own; until then
 * the statistics go anonymous rather than fail).
 */
export function storedSignIn(
  storage: Storage | undefined,
  key: string,
  now: number = Date.now(),
): StoredSignIn | null {
  try {
    const s = JSON.parse(read(storage, key) ?? 'null') as {
      access_token?: unknown;
      expires_at?: unknown;
      user?: { id?: unknown };
    } | null;
    if (!s || typeof s.access_token !== 'string' || typeof s.user?.id !== 'string') return null;
    if (typeof s.expires_at === 'number' && s.expires_at * 1000 < now + 30_000) return null;
    return { userId: s.user.id, accessToken: s.access_token };
  } catch {
    return null;
  }
}

/** Calls a database function, with the player's sign-in when there is one. */
function rpc(
  target: TelemetryTarget,
  signIn: () => StoredSignIn | null,
  fn: string,
  body: Record<string, unknown>,
  keepalive: boolean,
): Promise<Response> {
  return fetch(`${target.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    keepalive,
    headers: {
      'content-type': 'application/json',
      apikey: target.publishableKey,
      authorization: `Bearer ${signIn()?.accessToken ?? target.publishableKey}`,
    },
    body: JSON.stringify(body),
  });
}

export function httpSend(
  target: TelemetryTarget,
  signIn: () => StoredSignIn | null = () => null,
): Send {
  return (fn, body) => {
    void rpc(target, signIn, fn, body, true).catch(() => undefined);
  };
}

/** What the statistics need to know about the signed-in account. */
export interface AccountLink {
  /** The signed-in account on this device, or null. */
  userId: () => string | null;
  /** Links games this device reported anonymously to the signed-in account. */
  claim: (ids: string[]) => Promise<void>;
  /** Whether the studio left the signed-in account out of the statistics (null: unknown). */
  excluded: () => Promise<boolean | null>;
}

export function httpAccount(
  target: TelemetryTarget,
  signIn: () => StoredSignIn | null,
): AccountLink {
  return {
    userId: () => signIn()?.userId ?? null,
    claim: async (ids) => {
      await rpc(target, signIn, 'analytics_claim_games', { p_ids: ids }, false).catch(
        () => undefined,
      );
    },
    excluded: async () => {
      try {
        const res = await rpc(target, signIn, 'analytics_excluded', {}, false);
        if (!res.ok) return null;
        const value: unknown = await res.json();
        return typeof value === 'boolean' ? value : null;
      } catch {
        return null;
      }
    },
  };
}

const OPT_OUT_KEY = 'shelter.analytics.off.v1';
const SEEN_KEY = 'shelter.analytics.seen.v1';
const VISIT_KEY = 'shelter.analytics.visit.v1';
const PLAYED_KEY = 'shelter.analytics.played.v1';
const FIRST_DAY_KEY = 'shelter.analytics.first-day.v1';
const LAST_DAY_KEY = 'shelter.analytics.last-day.v1';
const CAME_BACK_KEY = 'shelter.analytics.came-back.v1';
const REPORTED_KEY = 'shelter.analytics.reported.v1';
const EXCLUDED_KEY = 'shelter.analytics.excluded.v1';

const DAY_MS = 86_400_000;
/** The UTC day number (the database counts days in UTC too). */
const dayOf = (ms: number) => Math.floor(ms / DAY_MS);

function read(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | undefined, key: string, value: string | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // Storage disabled: nothing to remember.
  }
}

/** Whether the player turned the statistics off (on this device). */
export function statisticsOff(storage: Storage | undefined = globalThis.localStorage): boolean {
  return read(storage, OPT_OUT_KEY) === '1';
}

export function setStatisticsOff(
  off: boolean,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  write(storage, OPT_OUT_KEY, off ? '1' : null);
}

/** Games are reported when they start, change status, and at most this often while played. */
export const HEARTBEAT_MS = 60_000;
/** How often the play clock is checked. */
export const TICK_MS = 15_000;
/** Without a tap, click or key for this long, the player is away, not playing. */
export const IDLE_MS = 180_000;

export interface TelemetryOptions {
  send: Send;
  local?: Storage | undefined;
  session?: Storage | undefined;
  now?: () => number;
  /** Whether the page is being looked at (time in a hidden tab is not play). */
  visible?: () => boolean;
  /** How the game is being played (survivor, equipment, trips), read from its save. */
  details?: (data: string) => object | null;
  /** The signed-in account, when the cloud is configured. */
  account?: AccountLink;
}

export class Telemetry {
  #send: Send;
  #local: Storage | undefined;
  #session: Storage | undefined;
  #now: () => number;
  #visible: () => boolean;
  #details: (data: string) => object | null;
  #last = new Map<string, { status: string; at: number }>();
  #played: Record<string, number>;
  #current: { id: string; summary: SessionSummary; data: string | undefined } | null = null;
  #activeAt = -Infinity;
  #tickAt: number | null = null;
  #account: AccountLink | undefined;
  /** The account last checked (claimed and asked whether it is left out), and if in progress. */
  #checked: string | null = null;
  #checking = false;

  constructor(options: TelemetryOptions) {
    this.#send = options.send;
    this.#local = options.local;
    this.#session = options.session;
    this.#now = options.now ?? Date.now;
    this.#visible = options.visible ?? (() => true);
    this.#details = options.details ?? (() => null);
    this.#account = options.account;
    try {
      this.#played = JSON.parse(read(this.#local, PLAYED_KEY) ?? '{}') as Record<string, number>;
    } catch {
      this.#played = {};
    }
  }

  #off(): boolean {
    // A device once signed in to an account left out of the statistics stays out, signed in or not.
    return statisticsOff(this.#local) || read(this.#local, EXCLUDED_KEY) === '1';
  }

  /**
   * When a (different) account is signed in: links this device's earlier games to it, and asks
   * whether it is left out of the statistics. Called on start and on every tick (cheap when the
   * account did not change). Returns when done, for tests.
   */
  async checkAccount(): Promise<void> {
    const account = this.#account;
    const user = account?.userId() ?? null;
    if (!account || !user || user === this.#checked || this.#checking) return;
    this.#checking = true;
    try {
      const ids = this.#reported();
      if (ids.length > 0) await account.claim(ids);
      const excluded = await account.excluded();
      if (excluded === null) return; // Try again on a later tick.
      write(this.#local, EXCLUDED_KEY, excluded ? '1' : null);
      this.#checked = user;
    } finally {
      this.#checking = false;
    }
  }

  /** The ids of the games this device reported lately. */
  #reported(): string[] {
    try {
      const ids: unknown = JSON.parse(read(this.#local, REPORTED_KEY) ?? '[]');
      return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  /** Once per browser session. */
  visit(): void {
    if (this.#off() || read(this.#session, VISIT_KEY)) return;
    write(this.#session, VISIT_KEY, '1');
    const first = read(this.#local, SEEN_KEY) === null;
    write(this.#local, SEEN_KEY, '1');
    const today = dayOf(this.#now());
    const stored = Number(read(this.#local, FIRST_DAY_KEY));
    // Browsers from before this was kept start counting today, as not new.
    const firstDay = Number.isInteger(stored) && stored > 0 && stored <= today ? stored : today;
    write(this.#local, FIRST_DAY_KEY, String(firstDay));
    const age = today - firstDay;
    const newDay = read(this.#local, LAST_DAY_KEY) !== String(today);
    write(this.#local, LAST_DAY_KEY, String(today));
    // The first time this browser comes back on a later day.
    const cameBack = age >= 1 && read(this.#local, CAME_BACK_KEY) === null;
    if (cameBack) write(this.#local, CAME_BACK_KEY, '1');
    this.#send('track_visit', {
      p_first: first,
      p_age: age,
      p_new_day: newDay,
      p_comeback: cameBack,
    });
  }

  /** The player tapped, clicked or pressed a key. */
  active(): void {
    this.#activeAt = this.#now();
  }

  /**
   * Called every TICK_MS: the time since the last tick counts as play while a game is running,
   * the page is on screen and the player did something in the last IDLE_MS. Also sends the
   * heartbeat of the game being played.
   */
  tick(): void {
    const now = this.#now();
    const since = this.#tickAt === null ? 0 : Math.min(now - this.#tickAt, TICK_MS * 2);
    this.#tickAt = now;
    void this.checkAccount();
    const cur = this.#current;
    if (this.#off() || !cur || cur.summary.status !== 'running') return;
    // An idle or hidden tab is not play, and not "playing now" either.
    if (!this.#visible() || now - this.#activeAt > IDLE_MS) return;
    if (since > 0) {
      this.#played[cur.id] = (this.#played[cur.id] ?? 0) + since / 1000;
      this.#remember();
    }
    this.#report(cur.id, cur.summary, cur.data, now);
  }

  /** A save of the game being played (`id` is its session id). */
  saved(id: string, summary: SessionSummary, data?: string): void {
    if (this.#off()) return;
    this.#current = { id, summary, data };
    this.#report(id, summary, data, this.#now());
  }

  #report(id: string, summary: SessionSummary, data: string | undefined, now: number): void {
    const last = this.#last.get(id);
    const changed = !last || last.status !== summary.status;
    if (!changed && now - last.at < HEARTBEAT_MS) return;
    if (!last) {
      const ids = this.#reported().filter((x) => x !== id);
      write(this.#local, REPORTED_KEY, JSON.stringify([...ids, id].slice(-50)));
    }
    this.#last.set(id, { status: summary.status, at: now });
    const played = Math.round(this.#played[id] ?? 0);
    const details = data === undefined ? null : this.#details(data);
    if (summary.status === 'running') this.#remember();
    else {
      // A finished game is reported for the last time: forget its clock.
      this.#played = Object.fromEntries(Object.entries(this.#played).filter(([k]) => k !== id));
      this.#remember();
    }
    this.#send('track_game', {
      p_id: id,
      p_scenario: summary.scenarioId,
      p_status: summary.status,
      p_day: Math.round(summary.day),
      p_played_seconds: played,
      ...(details ? { p_details: details } : {}),
    });
  }

  #remember(): void {
    // Keep only the most recent few games' clocks.
    const entries = Object.entries(this.#played).slice(-20);
    this.#played = Object.fromEntries(entries);
    write(this.#local, PLAYED_KEY, JSON.stringify(this.#played));
  }
}
