/** The languages the game is offered in. English is the source: every other file translates it. */
export const LOCALES = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
  { id: 'de', name: 'Deutsch' },
  { id: 'fr', name: 'Français' },
  { id: 'pt', name: 'Português' },
  { id: 'zh', name: '简体中文' },
  { id: 'ja', name: '日本語' },
] as const;

export type Locale = (typeof LOCALES)[number]['id'];

export const SOURCE_LOCALE: Locale = 'en';

export const LOCALE_IDS: Locale[] = LOCALES.map((l) => l.id);

export function isLocale(x: unknown): x is Locale {
  return typeof x === 'string' && (LOCALE_IDS as string[]).includes(x);
}

/** The closest offered language to the browser's (`pt-BR` → `pt`, `zh-CN` → `zh`), or English. */
export function preferredLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return SOURCE_LOCALE;
}

/** Category → key → text, as kept in src/data/i18n/<locale>.json. */
export type Messages = Record<string, Record<string, string>>;
