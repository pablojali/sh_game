import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromCsv, parseCsv, placeholders, toCsv } from './csv';
import { loadShipped, SOURCE, setLocale, t } from './i18n';
import { LOCALE_IDS, preferredLocale, SOURCE_LOCALE, type Locale, type Messages } from './locales';

const all = async () =>
  Object.fromEntries(
    await Promise.all(LOCALE_IDS.map(async (l) => [l, await loadShipped(l)] as const)),
  ) as Record<Locale, Messages>;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('Translations', () => {
  it('only translate keys the English source has, keeping its placeholders', async () => {
    const files = await all();
    for (const l of LOCALE_IDS) {
      if (l === SOURCE_LOCALE) continue;
      for (const [category, keys] of Object.entries(files[l]))
        for (const [key, text] of Object.entries(keys)) {
          const en = SOURCE[category]?.[key];
          expect(en, `${l}: ${category}.${key} is not in en.json`).toBeDefined();
          if (text)
            expect(placeholders(text), `${l}: ${category}.${key}`).toEqual(placeholders(en!));
        }
    }
  });

  it('every language translates every text (empty cells show English)', async () => {
    const files = await all();
    const missing = LOCALE_IDS.flatMap((l) =>
      Object.entries(SOURCE).flatMap(([category, keys]) =>
        Object.keys(keys)
          .filter((k) => !files[l][category]?.[k]?.trim())
          .map((k) => `${l}: ${category}.${k}`),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('has every key the code asks for', () => {
    const categories = new Set(Object.keys(SOURCE));
    const asked = new Set<string>();
    for (const file of sourceFiles(join(import.meta.dirname, '..'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/['`]([a-zA-Z]+)\.([a-zA-Z]+)['`]/g))
        if (categories.has(m[1]!)) asked.add(`${m[1]!}.${m[2]!}`);
    }
    const unknown = [...asked].filter((key) => {
      const [category, name] = key.split('.');
      return SOURCE[category!]?.[name!] === undefined;
    });
    expect(unknown).toEqual([]);
    expect(asked.size).toBeGreaterThan(50);
  });

  it('fills placeholders, falls back to English, then to the key', async () => {
    await setLocale('es');
    expect(t('common.day', { day: 3 })).toBe('Día 3');
    expect(t('nothing.here')).toBe('nothing.here');
    await setLocale('en');
    expect(t('home.continueDay', { day: 12 })).toBe('Continue · Day 12');
  });

  it('picks the browser language when it is offered', () => {
    expect(preferredLocale(['pt-BR', 'en'])).toBe('pt');
    expect(preferredLocale(['zh-CN'])).toBe('zh');
    expect(preferredLocale(['it-IT', 'ja'])).toBe('ja');
    expect(preferredLocale(['ko'])).toBe('en');
  });
});

describe('CSV for translators', () => {
  const source: Messages = {
    home: { title: 'Hello, "friend"', body: 'Line one\nline two' },
    common: { day: 'Day {day}' },
  };

  it('round-trips commas, quotes, line breaks and CJK text', () => {
    const csv = toCsv(source, {
      ja: { home: { title: 'こんにちは、「友」' }, common: { day: '{day}日目' } },
      es: { home: { body: 'Línea uno,\n"dos"' } },
    });
    expect(csv.startsWith('﻿category,key,en,es,')).toBe(true);
    const back = fromCsv(csv, source);
    expect(back.messages.ja).toEqual({
      home: { title: 'こんにちは、「友」' },
      common: { day: '{day}日目' },
    });
    expect(back.messages.es).toEqual({ home: { body: 'Línea uno,\n"dos"' } });
    expect(back.counts).toEqual({ ja: 2, es: 1 });
    expect(back.messages.en).toBeUndefined();
  });

  it('reads semicolon files and skips keys the game does not have', () => {
    const text = 'category;key;en;fr\r\nhome;title;x;Bonjour\r\nhome;gone;x;Parti\r\n';
    const back = fromCsv(text, source);
    expect(back.messages.fr).toEqual({ home: { title: 'Bonjour' } });
    expect(back.unknown).toEqual(['home.gone']);
    expect(parseCsv('a,"b ""c"""\n')).toEqual([['a', 'b "c"']]);
  });

  it('refuses a file without the key columns', () => {
    expect(() => fromCsv('foo,bar\n1,2\n', source)).toThrow(/category/);
  });
});
