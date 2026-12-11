import { LOCALE_IDS, SOURCE_LOCALE, type Locale, type Messages } from './locales';

/**
 * Every text in one spreadsheet, for translators: a row per key (`category`, `key`), the English
 * source, then a column per language. Written as RFC 4180 CSV with a byte-order mark so Excel and
 * Google Sheets read Chinese and Japanese correctly; read back the same way.
 */

const BOM = '﻿';

function cell(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(source: Messages, all: Partial<Record<Locale, Messages>>): string {
  const header = ['category', 'key', ...LOCALE_IDS];
  const rows = [header];
  for (const [category, keys] of Object.entries(source))
    for (const key of Object.keys(keys))
      rows.push([
        category,
        key,
        ...LOCALE_IDS.map((l) =>
          l === SOURCE_LOCALE ? (keys[key] ?? '') : (all[l]?.[category]?.[key] ?? ''),
        ),
      ]);
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Splits CSV text into rows of cells (quoted cells may hold commas, quotes and line breaks). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.startsWith(BOM) ? text.slice(1) : text;
  // Excel in some regions writes semicolons: take whichever the header uses.
  const firstLine = s.slice(0, s.search(/\r?\n|$/));
  const sep = !firstLine.includes(',') && firstLine.includes(';') ? ';' : ',';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface CsvImport {
  /** The translations found, by language (English is never taken from a spreadsheet). */
  messages: Partial<Record<Locale, Messages>>;
  /** Cells filled in, by language. */
  counts: Partial<Record<Locale, number>>;
  /** Rows whose key the game does not have (ignored). */
  unknown: string[];
}

/**
 * Reads a spreadsheet back. Only keys the game has are taken, and an empty cell leaves the
 * current text alone; English stays as the source in the project.
 */
export function fromCsv(text: string, source: Messages): CsvImport {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('The file is empty.');
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const catCol = col('category');
  const keyCol = col('key');
  if (catCol < 0 || keyCol < 0)
    throw new Error('The first row needs "category" and "key" columns.');
  const langs = LOCALE_IDS.filter((l) => l !== SOURCE_LOCALE && col(l) >= 0);
  if (langs.length === 0) throw new Error('No language column found (es, de, fr, pt, zh, ja).');
  const result: CsvImport = { messages: {}, counts: {}, unknown: [] };
  for (const row of rows) {
    const category = row[catCol]?.trim() ?? '';
    const key = row[keyCol]?.trim() ?? '';
    if (source[category]?.[key] === undefined) {
      result.unknown.push(`${category}.${key}`);
      continue;
    }
    for (const l of langs) {
      const value = row[col(l)] ?? '';
      if (value.trim() === '') continue;
      const table = (result.messages[l] ??= {});
      (table[category] ??= {})[key] = value;
      result.counts[l] = (result.counts[l] ?? 0) + 1;
    }
  }
  return result;
}

/** Placeholders (`{day}`) in a text, sorted: a translation must keep the same ones. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();
}
