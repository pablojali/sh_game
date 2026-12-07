import { Link } from 'react-router';
import { ROUTES } from '@/app/routes/paths';
import styles from './NotFoundPage.module.css';

export function NotFoundPage() {
  return (
    <div className={styles.page}>
      <p className={styles.code}>404</p>
      <h1 className={styles.title}>Sector not found</h1>
      <Link to={ROUTES.home} className={styles.link}>
        Return to entrance
      </Link>
    </div>
  );
}
