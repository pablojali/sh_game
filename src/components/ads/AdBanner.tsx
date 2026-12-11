import { t } from '@/i18n/i18n';
import { useEffect, useState } from 'react';
import { ADS, type AdsConfig } from './ads';
import styles from './Ads.module.css';

/** The banner slot of the trip screen: house promos, or an HTML snippet in a sandboxed frame. */
export function AdBanner({ seed, config = ADS }: { seed: number; config?: AdsConfig }) {
  const { promos, rotateMs, mode, html } = config.banner;
  const [i, setI] = useState(seed);
  useEffect(() => {
    if (mode === 'html' || promos.length < 2) return;
    const id = setInterval(() => setI((n) => n + 1), Math.max(1000, rotateMs));
    return () => clearInterval(id);
  }, [mode, promos.length, rotateMs]);
  if (mode === 'html' && html.trim()) {
    return (
      <aside className={styles.htmlBanner} aria-label={t('ads.advertisement')}>
        <iframe
          title={t('ads.advertisement')}
          srcDoc={html}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        />
      </aside>
    );
  }
  const promo = promos.length > 0 ? promos[i % promos.length] : undefined;
  if (!promo) return null;
  return (
    <aside className={styles.banner} aria-label={t('ads.advertisement')}>
      <span className={styles.adTag}>Ad</span>
      <div key={i % promos.length} className={styles.promo}>
        <strong>{promo.title}</strong>
        <span>{promo.text}</span>
      </div>
      <span className={styles.cta}>{promo.cta}</span>
    </aside>
  );
}
