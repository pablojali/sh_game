import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { syncLabel } from '@/app/cloud/syncLabel';
import { useOnline, useSync } from '@/app/player/playerContext';
import { ROUTES } from '@/app/routes/paths';
import { Icon } from '@/components/icons/Icon';
import styles from './AppShell.module.css';

/**
 * Full-viewport frame. Game screens are designed for one landscape screen; on narrow portrait
 * screens they stack and scroll, with a hint to rotate the device.
 */
export function AppShell() {
  const { pathname } = useLocation();
  const isHome = pathname === ROUTES.home;
  const status = syncLabel(useOnline(), useSync());
  return (
    <div className={styles.shell}>
      <ScrollRestoration />
      {!isHome && (
        <p className={styles.rotate} role="note">
          <Icon name="rotate" size={18} /> Rotate your device to landscape for the full view.
        </p>
      )}
      <main className={styles.main} data-wide={!isHome}>
        <Outlet />
      </main>
      {isHome && (
        <footer className={styles.footer}>
          <span>SHELTER</span>
          <span aria-hidden="true">·</span>
          <span>v{APP_CONFIG.version}</span>
          <span aria-hidden="true">·</span>
          <span>Pre-alpha</span>
          <span aria-hidden="true">·</span>
          <Link to={ROUTES.account} className={styles.footerLink}>
            Saves &amp; account
          </Link>
          <span className={styles.sync} data-tone={status.tone} title={status.text}>
            ● {status.text}
          </span>
          {__STUDIO__ && (
            <>
              <span aria-hidden="true">·</span>
              <Link to={ROUTES.studio} className={styles.footerLink}>
                Studio
              </Link>
            </>
          )}
        </footer>
      )}
    </div>
  );
}
