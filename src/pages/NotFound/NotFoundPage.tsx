import { Link } from 'react-router';
import { ROUTES } from '@/app/routes/paths';
import { useT } from '@/i18n/useT';
import styles from './NotFoundPage.module.css';

export function NotFoundPage() {
  const t = useT();
  return (
    <div className={styles.page}>
      <p className={styles.code}>404</p>
      <h1 className={styles.title}>{t('notFound.title')}</h1>
      <Link to={ROUTES.home} className={styles.link}>
        {t('notFound.back')}
      </Link>
    </div>
  );
}
