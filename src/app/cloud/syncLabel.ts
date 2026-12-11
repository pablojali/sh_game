import { t } from '@/i18n/i18n';
import type { SyncSnapshot } from './SyncService';

/** The one place the game suggests an account: never as a popup, never while playing. */
export function accountPitch(): string {
  return t('cloud.pitch');
}

export type SyncTone = 'quiet' | 'good' | 'busy' | 'bad';

/** A short, calm status for the footer and the account page. */
export function syncLabel(online: boolean, sync: SyncSnapshot): { text: string; tone: SyncTone } {
  if (!online) return { text: t('sync.offline'), tone: 'quiet' };
  switch (sync.state) {
    case 'disabled':
    case 'signed-out':
      return { text: t('sync.local'), tone: 'quiet' };
    case 'syncing':
      return { text: t('sync.syncing'), tone: 'busy' };
    case 'synced':
      return { text: t('sync.synced'), tone: 'good' };
    case 'pending':
      return { text: t('sync.pending'), tone: 'busy' };
    case 'offline':
      return { text: t('sync.offline'), tone: 'quiet' };
    case 'error':
      return { text: t('sync.error'), tone: 'bad' };
  }
}
