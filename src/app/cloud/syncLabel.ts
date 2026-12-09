import type { SyncSnapshot } from './SyncService';

/** The one place the game suggests an account: never as a popup, never while playing. */
export const ACCOUNT_PITCH =
  'Create a free account to back up your survival progress and continue playing on other devices.';

export type SyncTone = 'quiet' | 'good' | 'busy' | 'bad';

/** A short, calm status for the footer and the account page. */
export function syncLabel(online: boolean, sync: SyncSnapshot): { text: string; tone: SyncTone } {
  if (!online) return { text: 'Offline', tone: 'quiet' };
  switch (sync.state) {
    case 'disabled':
    case 'signed-out':
      return { text: 'Saved on this device', tone: 'quiet' };
    case 'syncing':
      return { text: 'Synchronizing', tone: 'busy' };
    case 'synced':
      return { text: 'Synchronized', tone: 'good' };
    case 'pending':
      return { text: 'Waiting to sync', tone: 'busy' };
    case 'offline':
      return { text: 'Offline', tone: 'quiet' };
    case 'error':
      return { text: 'Sync error · will retry', tone: 'bad' };
  }
}
