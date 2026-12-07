import { Outlet, ScrollRestoration } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import styles from './AppShell.module.css';

export function AppShell() {
  return (
    <div className={styles.shell}>
      <ScrollRestoration />
      <main className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        <span>SHELTER</span>
        <span aria-hidden="true">·</span>
        <span>v{APP_CONFIG.version}</span>
        <span aria-hidden="true">·</span>
        <span>Pre-alpha</span>
      </footer>
    </div>
  );
}
