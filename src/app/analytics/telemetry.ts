import type { SessionSummary } from '@/app/persistence/types';

/**
 * Anonymous play statistics for the Studio's Analysis page: how many visits, how many games,
 * how many are being played now, how they end and how long they last.
 *
 * Nothing personal is sent: no account, no player or device id, no address. A visit is a bare
 * "someone opened the game" (plus whether it is this browser's first time, a flag that never
 * leaves the device); a game is reported by the random id the device gave it, with its scenario,
 * status, survival day and the real minutes spent on it. The player can turn it off on the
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
/** A gap between two saves longer than this is time away, not play. */
const MAX_GAP_MS = 30_000;

export interface TelemetryOptions {
  send: Send;
  local?: Storage | undefined;
  session?: Storage | undefined;
  now?: () => number;
  /** Whether the page is being looked at (time in a hidden tab is not play). */
  visible?: () => boolean;
}

export class Telemetry {
  #send: Send;
  #local: Storage | undefined;
  #session: Storage | undefined;
  #now: () => number;
  #visible: () => boolean;
  #last = new Map<string, { status: string; at: number }>();
  #seenAt = new Map<string, number>();
  #played: Record<string, number>;

  constructor(options: TelemetryOptions) {
    this.#send = options.send;
    this.#local = options.local;
    this.#session = options.session;
    this.#now = options.now ?? Date.now;
    this.#visible = options.visible ?? (() => true);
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
    this.#send('track_visit', { p_first: first });
  }

  /** A save of the game being played (`id` is its session id). */
  saved(id: string, summary: SessionSummary): void {
    if (this.#off()) return;
    const now = this.#now();
    // Real time played: between saves close together, while the page is on screen.
    const seen = this.#seenAt.get(id);
    if (seen !== undefined && this.#visible()) {
      const gap = now - seen;
      if (gap > 0 && gap <= MAX_GAP_MS) this.#played[id] = (this.#played[id] ?? 0) + gap / 1000;
    }
    this.#seenAt.set(id, now);
    const last = this.#last.get(id);
    const changed = !last || last.status !== summary.status;
    if (!changed && now - last.at < HEARTBEAT_MS) return;
    this.#last.set(id, { status: summary.status, at: now });
    const played = Math.round(this.#played[id] ?? 0);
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
    });
  }

  #remember(): void {
    // Keep only the most recent few games' clocks.
    const entries = Object.entries(this.#played).slice(-20);
    this.#played = Object.fromEntries(entries);
    write(this.#local, PLAYED_KEY, JSON.stringify(this.#played));
  }
}
