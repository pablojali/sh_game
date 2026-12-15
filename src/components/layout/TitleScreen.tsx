import type { ReactNode } from 'react';
import city from '@/assets/boot-city.webp';
import logo from '@/assets/logo.webp';
import { useT } from '@/i18n/useT';
import styles from './TitleScreen.module.css';

/**
 * The title screen: the game logo over the ruined city. The start screen (loading bar) and the
 * home screen (New game, Continue) are both this one screen, so when the game has loaded the
 * picture and the logo stay where they are and only the middle changes.
 */
export function TitleScreen({
  top,
  children,
  footer,
}: {
  /** Top right corner (the language flag). */
  top?: ReactNode;
  /** Under the logo. */
  children: ReactNode;
  /** Along the bottom. */
  footer?: ReactNode;
}) {
  const t = useT();
  return (
    <div className={styles.screen} style={{ backgroundImage: `url(${city})` }}>
      {top && <div className={styles.top}>{top}</div>}
      <div className={styles.center}>
        <h1 className={styles.brand}>
          <img className={styles.logo} src={logo} alt={t('app.title')} />
        </h1>
        <div className={styles.slot}>{children}</div>
      </div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </div>
  );
}
