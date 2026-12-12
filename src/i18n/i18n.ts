import en from '@/data/i18n/en.json' with { type: 'json' };
import { readOverrides } from '@/data/overrides';
import { loadContentTexts } from './content';
import { applyLocaleDates } from './dates';
import { setEngineText } from '@/engine/text';
import { isLocale, preferredLocale, SOURCE_LOCALE, type Locale, type Messages } from './locales';

/**
 * The game's one place for text. Every string shown to the player has a key (`category.name`)
 * in src/data/i18n/en.json; the other languages translate those keys, and a missing translation
 * falls back to English. Only the language in use is downloaded.
 */

const STORAGE_KEY = 'shelter.locale.v1';
/** Studio overrides of a language file (edited in Studio, Development → Global → Interface & log, not yet committed). */
export const overrideId = (locale: Locale) => `i18n:${locale}`;

const STUDIO = typeof __STUDIO__ !== 'undefined' && __STUDIO__;

// (English is bundled: it is the fallback for every other language.)
const loaders = import.meta.glob<{ default: Messages }>([
  '../data/i18n/*.json',
  '!../data/i18n/en.json',
]);

export const SOURCE: Messages = en;

let locale: Locale = SOURCE_LOCALE;
let messages: Messages = SOURCE;
let source: Messages = SOURCE;
let version = 0;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function override(l: Locale): Messages | undefined {
  if (!STUDIO) return undefined;
  const value = readOverrides()[overrideId(l)];
  return value && typeof value === 'object' ? (value as Messages) : undefined;
}

/** A language's texts as the project ships them. */
export async function loadShipped(l: Locale): Promise<Messages> {
  if (l === SOURCE_LOCALE) return SOURCE;
  const load = loaders[`../data/i18n/${l}.json`];
  return load ? (await load()).default : {};
}

/** A language's texts as the game would show them (with this browser's Studio edits). */
export async function loadMessages(l: Locale): Promise<Messages> {
  return override(l) ?? loadShipped(l);
}

export function getLocale(): Locale {
  return locale;
}

/** The language picked before, else the browser's. */
export function initialLocale(): Locale {
  const saved = storage()?.getItem(STORAGE_KEY);
  if (isLocale(saved)) return saved;
  return preferredLocale(typeof navigator === 'undefined' ? [] : navigator.languages);
}

/** Switches the language (remembered on this device). Resolves once its texts are in. */
export async function setLocale(l: Locale): Promise<void> {
  const [next, base] = await Promise.all([
    loadMessages(l),
    loadMessages(SOURCE_LOCALE),
    loadContentTexts(l),
  ]);
  locale = l;
  applyLocaleDates(l);
  // The engine writes the log and the journal in the player's language too.
  setEngineText(next, l);
  messages = next;
  source = base;
  version += 1;
  storage()?.setItem(STORAGE_KEY, l);
  if (typeof document !== 'undefined') document.documentElement.lang = l === 'zh' ? 'zh-Hans' : l;
  for (const fn of listeners) fn();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function snapshot(): number {
  return version;
}

export type Params = Record<string, string | number>;

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in params ? String(params[name]) : all,
  );
}

function lookup(table: Messages, key: string): string | undefined {
  const dot = key.indexOf('.');
  const text = table[key.slice(0, dot)]?.[key.slice(dot + 1)];
  return text === '' ? undefined : text;
}

/**
 * The text for `key` (`category.name`) in the current language, with `{name}` placeholders
 * filled in. Falls back to English, then to the key itself.
 */
export function t(key: string, params?: Params): string {
  return fill(lookup(messages, key) ?? lookup(source, key) ?? key, params);
}

/** `one` when count is 1, else `other` (keys `<key>.one` style are up to the caller). */
export function plural(count: number, one: string, other: string, params?: Params): string {
  return t(count === 1 ? one : other, { count, ...params });
}

/** Numbers written the way the current language writes them. */
export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(locale === 'zh' ? 'zh-Hans' : locale, options);
}
