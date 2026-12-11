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
  };
  games: { total: number; last24h: number; last7d: number; playingNow: number; unfinished: number };
  scenarios: ScenarioStats[];
  daily: { day: string; visits: number; games: number }[] | null;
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
    const res = await fetch('/api/studio/analytics', { cache: 'no-store' });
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
