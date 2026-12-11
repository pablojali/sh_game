import type { SessionSummary } from '@/app/persistence/types';

/**
 * Anonymous play statistics for the Studio's Analysis page: how many visits, how many games,
 * how many are being played now, how they end and how long they last.
 *
 * Nothing personal is sent: no account, no player or device id, no address. A visit is a bare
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

export function httpSend(target: TelemetryTarget): Send {
  return (fn, body) => {
    void fetch(`${target.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'content-type': 'application/json',
        apikey: target.publishableKey,
        authorization: `Bearer ${target.publishableKey}`,
      },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  };
}

const OPT_OUT_KEY = 'shelter.analytics.off.v1';
const SEEN_KEY = 'shelter.analytics.seen.v1';
const VISIT_KEY = 'shelter.analytics.visit.v1';
const PLAYED_KEY = 'shelter.analytics.played.v1';
const FIRST_DAY_KEY = 'shelter.analytics.first-day.v1';
const LAST_DAY_KEY = 'shelter.analytics.last-day.v1';
const CAME_BACK_KEY = 'shelter.analytics.came-back.v1';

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

  constructor(options: TelemetryOptions) {
    this.#send = options.send;
    this.#local = options.local;
    this.#session = options.session;
    this.#now = options.now ?? Date.now;
    this.#visible = options.visible ?? (() => true);
    this.#details = options.details ?? (() => null);
    try {
      this.#played = JSON.parse(read(this.#local, PLAYED_KEY) ?? '{}') as Record<string, number>;
    } catch {
      this.#played = {};
    }
  }

  #off(): boolean {
    return statisticsOff(this.#local);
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
