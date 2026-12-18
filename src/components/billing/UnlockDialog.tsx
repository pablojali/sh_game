import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { ROUTES } from '@/app/routes/paths';
import { useBilling, useOnline, usePlayer, useSync } from '@/app/player/playerContext';
import { Button } from '@/components/common/Button';
import { useT } from '@/i18n/useT';
import styles from '@/components/feedback/FeedbackDialog.module.css';

/**
 * Asks for the full game: one purchase opens every disaster after the free one. Buying needs an
 * account, so the purchase follows the player to every device (web and Android).
 */
export function UnlockDialog({
  scenarioName,
  onClose,
  onUnlocked,
}: {
  scenarioName: string;
  onClose: () => void;
  onUnlocked: () => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const { billing } = usePlayer();
  const { owned, busy, error, store } = useBilling();
  const user = useSync().user;
  const online = useOnline();

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [onClose, busy]);

  useEffect(() => {
    if (owned) onUnlocked();
  }, [owned, onUnlocked]);

  return (
    <div className={styles.backdrop} onClick={busy ? undefined : onClose}>
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="unlock-title" className={styles.title}>
          {t('unlock.title')}
        </h2>
        <p className={styles.lead}>{t('unlock.lead', { scenario: scenarioName })}</p>
        <ul className={styles.small}>
          <li>{t('unlock.allDisasters')}</li>
          <li>{t('unlock.oncePayment')}</li>
          <li>{t('unlock.everyDevice')}</li>
        </ul>

        {!store ? (
          <p className={styles.small}>{t('unlock.unavailable')}</p>
        ) : !user ? (
          <p className={styles.small}>{t('unlock.needAccount')}</p>
        ) : !online ? (
          <p className={styles.error}>{t('unlock.offline')}</p>
        ) : null}
        {error === 'pending' ? (
          <p className={styles.small}>{t('unlock.pending')}</p>
        ) : error ? (
          <p className={styles.error} role="alert">
            {t('unlock.failed', { error })}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('common.back')}
          </Button>
          {store && user && (
            <Button
              variant="ghost"
              disabled={busy || !online}
              onClick={() => void billing.restore()}
            >
              {t('unlock.restore')}
            </Button>
          )}
          {store && !user && (
            <Button onClick={() => void navigate(ROUTES.account)}>{t('unlock.signIn')}</Button>
          )}
          {store && user && (
            <Button disabled={busy || !online} onClick={() => void billing.buy()}>
              {busy ? t('unlock.working') : t('unlock.buy')}
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
