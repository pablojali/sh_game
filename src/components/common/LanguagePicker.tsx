import { useEffect, useRef, useState } from 'react';
import { setLocale } from '@/i18n/i18n';
import { LOCALES } from '@/i18n/locales';
import { useLocale, useT } from '@/i18n/useT';
import { Flag } from './Flag';
import styles from './LanguagePicker.module.css';

/** The current language's flag; a click opens the list of languages. */
export function LanguagePicker({ className }: { className?: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Close on a click elsewhere or on Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const current = LOCALES.find((l) => l.id === locale) ?? LOCALES[0];
  return (
    <div ref={root} className={`${styles.picker} ${className ?? ''}`}>
      <button
        type="button"
        className={styles.toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('common.language')}: ${current.name}`}
        title={t('common.language')}
        onClick={() => setOpen((o) => !o)}
      >
        <Flag locale={locale} size={26} />
      </button>
      {open && (
        <ul className={styles.menu} role="listbox" aria-label={t('common.language')}>
          {LOCALES.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                role="option"
                aria-selected={l.id === locale}
                lang={l.id}
                onClick={() => {
                  setOpen(false);
                  // The game's data is read in one language when it loads: reload into the new one.
                  if (l.id !== locale) void setLocale(l.id).then(() => window.location.reload());
                }}
              >
                <Flag locale={l.id} />
                <span>{l.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
