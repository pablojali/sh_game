import type { PlayerStatistics } from '@/app/persistence/types';
import type { CloudBackend, CloudSave, CloudUser } from '../types';

/**
 * An in-memory cloud with the same rules as the Supabase one (per-user rows, compare-and-set
 * on version, versions only go up), shared by several fake devices in tests.
 */
export class FakeCloud {
  saves = new Map<string, CloudSave & { userId: string }>();
  stats = new Map<string, PlayerStatistics>();
  users = new Map<string, { password: string; user: CloudUser }>();
  /** Password-reset emails asked for, newest last. */
  resetRequests: { email: string; redirectTo: string }[] = [];
  /** Accounts that own the full game (by id), and Play tokens the fake store accepts. */
  owners = new Set<string>();
  playTokens = new Set<string>();
  /** When set, every call fails as if the network or server were down. */
  down = false;
  #nextId = 1;

  addUser(email: string, password: string): CloudUser {
    const user = {
      id: `00000000-0000-4000-8000-${String(this.#nextId++).padStart(12, '0')}`,
      email,
    };
    this.users.set(email, { password, user });
    return user;
  }

  /** One device's connection: its own signed-in user. */
  device(): CloudBackend & { signedIn: CloudUser | null } {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the devices share this cloud
    const cloud = this;
    const listeners = new Set<(u: CloudUser | null) => void>();
    const check = () => {
      if (cloud.down) throw new Error('Network request failed');
    };
    const me = () => {
      check();
      if (!api.signedIn) throw new Error('Not signed in');
      return api.signedIn;
    };
    const api: CloudBackend & { signedIn: CloudUser | null } = {
      signedIn: null,
      async getUser() {
        check();
        return api.signedIn;
      },
      onAuthChange(l) {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      async signUp(email, password) {
        check();
        if (cloud.users.has(email)) throw new Error('User already registered');
        api.signedIn = cloud.addUser(email, password);
        for (const l of listeners) l(api.signedIn);
        return { user: api.signedIn, confirmEmail: false };
      },
      async signIn(email, password) {
        check();
        const u = cloud.users.get(email);
        if (!u || u.password !== password) throw new Error('Invalid login credentials');
        api.signedIn = u.user;
        for (const l of listeners) l(api.signedIn);
        return u.user;
      },
      async requestPasswordReset(email, redirectTo) {
        check();
        cloud.resetRequests.push({ email, redirectTo });
      },
      async updatePassword(password) {
        const user = me();
        const entry = [...cloud.users.values()].find((u) => u.user.id === user.id);
        if (entry) entry.password = password;
      },
      async signOut() {
        api.signedIn = null;
        for (const l of listeners) l(null);
      },
      async listSaves() {
        const id = me().id;
        return [...cloud.saves.values()]
          .filter((s) => s.userId === id)
          .map(({ sessionId, version, updatedAt, deviceId }) => ({
            sessionId,
            version,
            updatedAt,
            deviceId,
          }));
      },
      async getSave(sessionId) {
        const id = me().id;
        const s = cloud.saves.get(sessionId);
        if (!s || s.userId !== id) return null;
        const { userId, ...save } = s;
        void userId;
        return structuredClone(save);
      },
      async pushSave(save, expected) {
        const id = me().id;
        const current = cloud.saves.get(save.sessionId);
        if (current && current.userId !== id) return 'conflict';
        if ((current?.version ?? null) !== expected) return 'conflict';
        if (current && save.version <= current.version) throw new Error('Version must increase');
        cloud.saves.set(save.sessionId, { ...structuredClone(save), userId: id });
        return 'ok';
      },
      async pushStatistics(stats) {
        cloud.stats.set(me().id, structuredClone(stats));
      },
      async deleteAccount() {
        const id = me().id;
        for (const [k, s] of cloud.saves) if (s.userId === id) cloud.saves.delete(k);
        cloud.stats.delete(id);
        for (const [email, u] of cloud.users) if (u.user.id === id) cloud.users.delete(email);
        cloud.owners.delete(id);
        api.signedIn = null;
      },
      async ownsFullGame() {
        return cloud.owners.has(me().id);
      },
      async verifyPlayPurchase(purchaseToken) {
        const id = me().id;
        if (!cloud.playTokens.has(purchaseToken))
          throw new Error('Google Play does not know this purchase.');
        cloud.owners.add(id);
      },
    };
    return api;
  }
}
