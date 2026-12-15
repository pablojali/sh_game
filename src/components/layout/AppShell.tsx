import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { APP_CONFIG } from '@/app/config';
import { syncLabel } from '@/app/cloud/syncLabel';
import { useOnline, useSync } from '@/app/player/playerContext';
import { ROUTES } from '@/app/routes/paths';
import { RotateGate } from '@/components/layout/RotateGate';
import { useT } from '@/i18n/useT';
import styles from './AppShell.module.css';

/**
 * Full-viewport frame. Game screens are designed for one landscape screen: on a phone held
 * upright they are covered by a prompt to turn it.
 */
export function AppShell() {
  const { pathname } = useLocation();
  const isHome = pathname === ROUTES.home;
  const t = useT();
  const status = syncLabel(useOnline(), useSync());
  return (
    <div className={styles.shell}>
      <ScrollRestoration />
      {!isHome && pathname !== ROUTES.account && <RotateGate />}
      {/* Account is a long form: on a short landscape screen it scrolls instead of being cut. */}
      <main className={styles.main} data-wide={!isHome} data-scroll={pathname === ROUTES.account}>
        <Outlet />
      </main>
      {isHome && (
        <footer className={styles.footer}>
          <span>SHELTER</span>
          <span aria-hidden="true">·</span>
          <span>v{APP_CONFIG.version}</span>
          <span aria-hidden="true">·</span>
          <span>{t('game.preAlpha')}</span>
          <span aria-hidden="true">·</span>
          <Link to={ROUTES.account} className={styles.footerLink}>
            {t('game.savesAccount')}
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
