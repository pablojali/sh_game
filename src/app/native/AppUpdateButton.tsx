import { useSyncExternalStore } from 'react';
import { Button } from '@/components/common/Button';
import { useT } from '@/i18n/useT';
import { installMessage } from './installMessage';
import { pendingApp, subscribePendingApp } from './pending';
import { useAppInstall } from './useAppInstall';
import styles from './AppUpdateButton.module.css';

/** On the home screen, when the player left a new app version for later. */
export function AppUpdateButton({ className }: { className?: string }) {
  const t = useT();
  const url = useSyncExternalStore(subscribePendingApp, pendingApp, pendingApp);
  const install = useAppInstall(url);
  if (!url) return null;
  const message = installMessage(t, install.phase, install.percent);
  return (
    <div className={[styles.update, className].filter(Boolean).join(' ')}>
      <Button
        variant="ghost"
        onClick={() => void install.start()}
        disabled={install.phase === 'downloading'}
      >
        {t('home.updateApp')}
      </Button>
      {message && (
        <p className={styles.message} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
