import { studioApi } from './api';
/** Reading and summing the Analysis page's statistics (see Analysis.tsx). */

/** What `/api/studio/analytics` returns (the `studio_analytics` database function). */
export interface AnalyticsReport {
  generatedAt: string;
  visits: {
    total: number;
    last24h: number;
    last7d: number;
    firstVisits: number;
    firstVisits7d: number;
    /** Visits from players back on a later day, last 7 days (one per player and day). */
    returning7d?: number;
  };
  /** New players who came back: on any later day, or exactly 1, 7 or 30 days later. */
  retention?: Record<'cameBack' | 'day1' | 'day7' | 'day30', { base: number; back: number }>;
  /** Active play time (minutes) over every game. */
  play?: {
    totalMinutes: number;
    avgMinutes: number | null;
    medianMinutes: number | null;
    perPlayerMinutes: number | null;
    buckets: { label: string; games: number }[];
  };
  games: { total: number; last24h: number; last7d: number; playingNow: number; unfinished: number };
  scenarios: ScenarioStats[];
  daily: DailyStats[] | null;
  /** How games are played (games that report it: newer game versions). */
  profiles?: Profiles;
  /** The latest 100 games, newest first. */
  recentGames?: GameRow[];
  /** Signed-in and anonymous games, and the accounts left out of the statistics. */
  players?: Players;
}

export interface Players {
  signedInGames: number;
  signedInPlayers: number;
  anonymousGames: number;
  excluded: { email: string; since: string; games: number }[];
}

export interface Profiles {
  games: number;
  genders: Record<string, number>;
  equipment: { id: string; games: number }[];
  avgSpent: number | null;
  avgBudget: number | null;
  avgTrips: number | null;
  avgVoluntaryTrips: number | null;
  objectives: Record<string, number>;
  hours: Record<string, number>;
  causes: { cause: string; games: number }[];
}

/** What a game reports about how it is played (see app/analytics/profile.ts). */
export interface GameDetails {
  gender?: string;
  purchased?: string[];
  spent?: number;
  budget?: number;
  trips?: number;
  voluntaryTrips?: number;
  objectives?: Record<string, number>;
  hours?: Record<string, number>;
  signals?: number;
  medicalUses?: number;
  health?: number;
  cause?: string | null;
}

export interface GameRow {
  id: string;
  scenarioId: string;
  startedAt: string;
  lastSeenAt: string;
  status: string;
  live: boolean;
  day: number;
  playedSeconds: number;
  details: GameDetails | null;
  /** The account's email when it was played signed in; null when anonymous. */
  player?: string | null;
}

export interface DailyStats {
  day: string;
  visits: number;
  games: number;
  newVisitors?: number;
  returning?: number;
}

export interface ScenarioStats {
  scenarioId: string;
  games: number;
  playingNow: number;
  unfinished: number;
  rescued: number;
  deceased: number;
  survived: number;
  abandoned: number;
  /** Average real minutes of the finished games (null: none finished yet). */
  avgPlayedMinutes: number | null;
  avgPlayedMinutesAll: number | null;
  avgDays: number | null;
}

export type Load =
  | { kind: 'loading' }
  | { kind: 'ok'; report: AnalyticsReport }
  | { kind: 'error'; text: string; setup: boolean };

export async function fetchAnalytics(): Promise<Load> {
  try {
    const res = await fetch(studioApi('analytics'), { cache: 'no-store' });
    const body = (await res.json().catch(() => ({}))) as Partial<AnalyticsReport> & {
      error?: string;
      setup?: boolean;
    };
    if (!res.ok)
      return {
        kind: 'error',
        text: body.error ?? `The studio answered ${String(res.status)}.`,
        setup: Boolean(body.setup) || res.status === 404,
      };
    return { kind: 'ok', report: body as AnalyticsReport };
  } catch {
    return { kind: 'error', text: 'Could not reach the studio server.', setup: false };
  }
}

export const pct = (part: number, whole: number) =>
  whole > 0 ? `${String(Math.round((part / whole) * 100))}%` : '–';

/** "1 h 05 min" / "12 min" / "–". */
export function minutes(m: number | null | undefined): string {
  if (m === null || m === undefined) return '–';
  const total = Math.round(m);
  if (total === 0 && m > 0) return '< 1 min';
  if (total < 60) return `${String(total)} min`;
  return `${String(Math.floor(total / 60))} h ${String(total % 60).padStart(2, '0')} min`;
}

/** Outcome totals over every scenario. */
export function totals(list: ScenarioStats[]) {
  const sum = (k: keyof ScenarioStats) =>
    list.reduce((s, x) => s + (typeof x[k] === 'number' ? x[k] : 0), 0);
  return {
    rescued: sum('rescued'),
    deceased: sum('deceased'),
    survived: sum('survived'),
    abandoned: sum('abandoned'),
    unfinished: sum('unfinished'),
    playingNow: sum('playingNow'),
    games: sum('games'),
  };
}

/** Leaves a player's account out of the statistics, or puts it back. Returns an error or null. */
export async function setPlayerExcluded(email: string, excluded: boolean): Promise<string | null> {
  try {
    const res = await fetch(studioApi('analytics/exclude'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, excluded }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `The studio answered ${String(res.status)}.`;
  } catch {
    return 'Could not reach the studio server.';
  }
}

/** Chart series colors (checked for colour-blind separation and contrast on the dark surface). */
export const SERIES_COLORS = ['#d4852a', '#5b9bd5', '#6fb98f'] as const;
