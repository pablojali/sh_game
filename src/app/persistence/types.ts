import type { GameStatus } from '@/types/simulation.types';

/** This install's player. Created on first launch; never needs an account. */
export interface PlayerProfile {
  /** Local player UUID: identifies the player and their saves on this device. */
  playerId: string;
  /** Identifies this device in cloud saves (several devices can share an account). */
  deviceId: string;
  createdAt: string;
  /** The account the player linked on this device, while signed in. */
  accountId: string | null;
  /** The last account linked here, kept after sign-out to warn before linking another one. */
  lastAccountId: string | null;
  lastAccountEmail: string | null;
  linkedAt: string | null;
  updatedAt: string;
}

/**
 * - local: anonymous, stays on this device;
 * - pending: has changes the cloud does not have yet;
 * - synced: the cloud has exactly this version;
 * - error: the last upload failed (retried later; the local copy is untouched).
 */
export type SyncStatus = 'local' | 'pending' | 'synced' | 'error';

/** What the save list, statistics and cloud need to know about a game without loading it. */
export interface SessionSummary {
  scenarioId: string;
  difficulty: number;
  status: GameStatus | 'abandoned';
  /** Survival day (1-based). */
  day: number;
  health: number;
  trips: number;
}

/** One survival game: its full save plus bookkeeping. */
export interface SessionRecord {
  sessionId: string;
  playerId: string;
  /** The account it belongs to, or null while anonymous. Only the owner's sessions sync. */
  ownerId: string | null;
  summary: SessionSummary;
  /** The engine's serialised save (SaveSerializer). */
  saveData: string;
  /** The previous good save, used if `saveData` cannot be read. */
  backupData: string | null;
  /** Local version: +1 on every save. */
  version: number;
  /** The version the cloud is known to hold, or null if never uploaded. */
  cloudVersion: number | null;
  syncStatus: SyncStatus;
  lastSyncError: string | null;
  createdAt: string;
  /** Last local update (ISO). */
  updatedAt: string;
  deviceId: string;
  /** Set on a copy made to keep both sides of a sync conflict: the session it forked from. */
  conflictOf: string | null;
}

export interface PlayerStatistics {
  gamesStarted: number;
  survived: number;
  rescued: number;
  died: number;
  abandoned: number;
  /** Most survival days reached in one game. */
  bestDay: number;
  totalDays: number;
  totalTrips: number;
  achievements: string[];
  updatedAt: string;
}
