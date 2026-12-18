import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { SessionSummary } from '@/app/persistence/types';
import { AUTH_STORAGE_KEY, type CloudConfig } from './config';
import type { CloudBackend, CloudSave, CloudSaveMeta, CloudUser } from './types';

/** What `player_saves.save_data` holds: the engine save kept byte for byte, as a string. */
interface StoredSave {
  format: 'shelter-cloud-save';
  summary: SessionSummary;
  save: string;
}

interface SaveRow {
  id: string;
  version: number;
  updated_at: string;
  device_id: string;
  save_data?: StoredSave;
}

const UNIQUE_VIOLATION = '23505';

function toUser(user: User | null | undefined): CloudUser | null {
  return user ? { id: user.id, email: user.email ?? null } : null;
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

/**
 * The cloud backend on Supabase (Auth + Postgres with Row Level Security, see
 * supabase/migrations). Loaded with a dynamic import, so the client is only downloaded by
 * players who use an account.
 */
export async function createSupabaseBackend(config: CloudConfig): Promise<CloudBackend> {
  const { createClient } = await import('@supabase/supabase-js');
  const client: SupabaseClient = createClient(config.url, config.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_STORAGE_KEY },
  });

  const userId = async (): Promise<string> => {
    const { data } = await client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Not signed in');
    return id;
  };

  const meta = (row: SaveRow): CloudSaveMeta => ({
    sessionId: row.id,
    version: row.version,
    updatedAt: row.updated_at,
    deviceId: row.device_id,
  });

  return {
    async getUser() {
      const { data: session } = await client.auth.getSession();
      if (!session.session) return null;
      // Validates the session with the server; on a network error keep the stored one.
      const { data, error } = await client.auth.getUser();
      if (error && error.status !== undefined && error.status >= 400 && error.status < 500)
        return null;
      return toUser(data.user ?? session.session.user);
    },

    onAuthChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        listener(toUser(session?.user));
      });
      return () => data.subscription.unsubscribe();
    },

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password });
      fail(error);
      return { user: toUser(data.user), confirmEmail: !data.session };
    },

    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      fail(error);
      const user = toUser(data.user);
      if (!user) throw new Error('Sign-in failed');
      return user;
    },

    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' });
      fail(error);
    },

    async requestPasswordReset(email, redirectTo) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      fail(error);
    },

    async updatePassword(password) {
      const { error } = await client.auth.updateUser({ password });
      fail(error);
    },

    async listSaves() {
      const { data, error } = await client
        .from('player_saves')
        .select('id, version, updated_at, device_id');
      fail(error);
      return (data as SaveRow[]).map(meta);
    },

    async getSave(sessionId) {
      const { data, error } = await client
        .from('player_saves')
        .select('id, version, updated_at, device_id, save_data')
        .eq('id', sessionId)
        .maybeSingle();
      fail(error);
      const row = data as SaveRow | null;
      const stored = row?.save_data;
      if (!row || stored?.format !== 'shelter-cloud-save' || typeof stored.save !== 'string')
        return null;
      return { ...meta(row), summary: stored.summary, saveData: stored.save } satisfies CloudSave;
    },

    async pushSave(save, expected) {
      const row = {
        save_data: {
          format: 'shelter-cloud-save',
          summary: save.summary,
          save: save.saveData,
        } satisfies StoredSave,
        version: save.version,
        updated_at: save.updatedAt,
        device_id: save.deviceId,
        scenario_id: save.summary.scenarioId,
        status: save.summary.status,
      };
      if (expected === null) {
        const { error } = await client
          .from('player_saves')
          .insert({ ...row, id: save.sessionId, user_id: await userId() });
        if (error?.code === UNIQUE_VIOLATION) return 'conflict';
        fail(error);
        return 'ok';
      }
      // Compare-and-set: only replaces the version this device last saw.
      const { data, error } = await client
        .from('player_saves')
        .update(row)
        .eq('id', save.sessionId)
        .eq('version', expected)
        .select('id');
      fail(error);
      return data?.length === 1 ? 'ok' : 'conflict';
    },

    async pushStatistics(stats) {
      const { error } = await client
        .from('player_statistics')
        .upsert(
          { user_id: await userId(), statistics: stats, updated_at: stats.updatedAt },
          { onConflict: 'user_id' },
        );
      fail(error);
    },

    async deleteAccount() {
      const { error } = await client.rpc('delete_my_account');
      fail(error);
      await client.auth.signOut({ scope: 'local' });
    },

    async ownsFullGame() {
      const { data, error } = await client
        .from('entitlements')
        .select('id')
        .eq('user_id', await userId())
        .eq('product', 'full_game')
        .is('revoked_at', null)
        .limit(1);
      fail(error);
      return (data ?? []).length > 0;
    },

    async verifyPlayPurchase(purchaseToken, productId) {
      await userId();
      const { error } = await client.functions.invoke('play-verify', {
        body: { purchaseToken, productId },
      });
      if (error) throw new Error(error.message);
    },
  };
}
