import { setDateFormatter, type DateStyle } from '@/engine/selectors';
import type { Locale } from './locales';

const OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { day: 'numeric', month: 'short', timeZone: 'UTC' },
  year: { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
  long: { day: 'numeric', month: 'long', timeZone: 'UTC' },
};

/** Game dates (the log, the clock, the journal) in the language's own way of writing them. */
export function applyLocaleDates(locale: Locale): void {
  if (locale === 'en') {
    setDateFormatter(null);
    return;
  }
  const tag = locale === 'zh' ? 'zh-Hans' : locale;
  const formats = Object.fromEntries(
    Object.entries(OPTIONS).map(([style, options]) => [
      style,
      new Intl.DateTimeFormat(tag, options),
    ]),
  ) as Record<DateStyle, Intl.DateTimeFormat>;
  setDateFormatter((year, month, day, style) =>
    formats[style].format(new Date(Date.UTC(year, month - 1, day))),
  );
}
