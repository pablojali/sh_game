import { useEffect, useState } from 'react';
import { HOUSE_PROMOS } from './ads';
import styles from './Ads.module.css';

/** The banner slot of the trip screen. House promos for now; a network banner later. */
export function AdBanner({ seed }: { seed: number }) {
  const [i, setI] = useState(seed % HOUSE_PROMOS.length);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % HOUSE_PROMOS.length), 4500);
    return () => clearInterval(id);
  }, []);
  const promo = HOUSE_PROMOS[i] ?? HOUSE_PROMOS[0];
  if (!promo) return null;
  return (
    <aside className={styles.banner} aria-label="Advertisement">
      <span className={styles.adTag}>Ad</span>
      <div key={i} className={styles.promo}>
        <strong>{promo.title}</strong>
        <span>{promo.text}</span>
      </div>
      <span className={styles.cta}>{promo.cta}</span>
    </aside>
  );
}
