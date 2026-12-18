import type { RemoteSession } from '@/app/persistence/PlayerRepository';
import type { PlayerStatistics } from '@/app/persistence/types';

export interface CloudUser {
  id: string;
  email: string | null;
}

/** What the cloud list says about a save, without its data. */
export interface CloudSaveMeta {
  sessionId: string;
  version: number;
  updatedAt: string;
  deviceId: string;
}

/** A full cloud save: the same shape the repository stores. */
export type CloudSave = RemoteSession;

export interface SignUpResult {
  user: CloudUser | null;
  /** The account exists but must be confirmed from the email before signing in. */
  confirmEmail: boolean;
}

/**
 * The cloud service, behind an interface so the sync logic is tested without a network and
 * the game never imports the Supabase client unless the player uses an account.
 */
export interface CloudBackend {
  getUser(): Promise<CloudUser | null>;
  onAuthChange(listener: (user: CloudUser | null) => void): () => void;
  signUp(email: string, password: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<CloudUser>;
  signOut(): Promise<void>;
  /**
   * Emails a link to choose a new password. It leads to `redirectTo`, signed in. Says nothing
   * about whether the address has an account.
   */
  requestPasswordReset(email: string, redirectTo: string): Promise<void>;
  /** Sets a new password for the signed-in account. */
  updatePassword(password: string): Promise<void>;
  listSaves(): Promise<CloudSaveMeta[]>;
  getSave(sessionId: string): Promise<CloudSave | null>;
  /**
   * Writes a save only if the cloud holds version `expected` of it (null: only if the cloud
   * does not have it yet). Anything else is a conflict and changes nothing.
   */
  pushSave(save: CloudSave, expected: number | null): Promise<'ok' | 'conflict'>;
  pushStatistics(stats: PlayerStatistics): Promise<void>;
  /** Deletes the account and all its cloud data. */
  deleteAccount(): Promise<void>;
  /** Whether the signed-in account owns the full game (bought and not refunded). */
  ownsFullGame(): Promise<boolean>;
  /** Has the server check a Google Play purchase and, if paid, unlock the game for the account. */
  verifyPlayPurchase(purchaseToken: string, productId: string): Promise<void>;
}
