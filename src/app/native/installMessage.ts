import type { t as translate } from '@/i18n/i18n';
import type { InstallPhase } from './useAppInstall';

/** What the player reads while the new APK is on its way. */
export function installMessage(t: typeof translate, phase: InstallPhase, percent: number): string {
  switch (phase) {
    case 'downloading':
      return t('boot.installing', { percent });
    case 'permission':
      return t('boot.allow');
    case 'installing':
      return t('boot.confirm');
    case 'failed':
      return t('boot.failed');
    default:
      return '';
  }
}
