import type { PlayerStatistics, SessionRecord } from './types';

export interface Achievement {
  id: string;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-night', title: 'First night', description: 'Start a survival game.' },
  { id: 'scavenger', title: 'Scavenger', description: 'Make a trip outside the shelter.' },
  { id: 'survivor', title: 'Survivor', description: 'Hold out until the end of a scenario.' },
  { id: 'rescued', title: 'Found', description: 'Be rescued by a sweep team.' },
  { id: 'unbroken', title: 'Unbroken', description: 'Finish a scenario with 80% health or more.' },
  { id: 'veteran', title: 'Veteran', description: 'Finish three games, whatever the outcome.' },
];

/**
 * Statistics are derived from the saved games, so every device that has the same games shows
 * the same numbers and nothing can be counted twice. Conflict copies are left out: they repeat
 * a game that is already counted.
 */
export function computeStatistics(sessions: SessionRecord[], now: string): PlayerStatistics {
  const games = sessions.filter((s) => !s.conflictOf);
  const ended = (s: SessionRecord) =>
    s.summary.status !== 'running' && s.summary.status !== 'abandoned';
  const count = (status: SessionRecord['summary']['status']) =>
    games.filter((s) => s.summary.status === status).length;
  const stats: PlayerStatistics = {
    gamesStarted: games.length,
    survived: count('survived'),
    rescued: count('rescued'),
    died: count('deceased'),
    abandoned: count('abandoned'),
    bestDay: Math.max(0, ...games.map((s) => s.summary.day)),
    totalDays: games.reduce((sum, s) => sum + s.summary.day, 0),
    totalTrips: games.reduce((sum, s) => sum + s.summary.trips, 0),
    achievements: [],
    updatedAt: now,
  };
  const won = games.filter(
    (s) => s.summary.status === 'survived' || s.summary.status === 'rescued',
  );
  const earned: Record<string, boolean> = {
    'first-night': games.length > 0,
    scavenger: stats.totalTrips > 0,
    survivor: stats.survived > 0,
    rescued: stats.rescued > 0,
    unbroken: won.some((s) => s.summary.health >= 80),
    veteran: games.filter(ended).length >= 3,
  };
  stats.achievements = ACHIEVEMENTS.filter((a) => earned[a.id]).map((a) => a.id);
  return stats;
}
