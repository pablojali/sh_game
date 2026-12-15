import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { ROUTES } from '@/app/routes/paths';
import { RotateGate } from '@/components/layout/RotateGate';
import styles from './AppShell.module.css';

/**
 * Full-viewport frame. Game screens are designed for one landscape screen: on a phone held
 * upright they are covered by a prompt to turn it. The home screen is the title screen, over
 * the whole frame (its footer has the version, saves and feedback).
 */
export function AppShell() {
  const { pathname } = useLocation();
  const isHome = pathname === ROUTES.home;
  return (
    <div className={styles.shell}>
      <ScrollRestoration />
      {!isHome && pathname !== ROUTES.account && <RotateGate />}
      {/* Account is a long form: on a short landscape screen it scrolls instead of being cut. */}
      <main className={styles.main} data-wide={!isHome} data-scroll={pathname === ROUTES.account}>
        <Outlet />
      </main>
    </div>
  );
}
