import en from '../data/i18n/en.json' with { type: 'json' };

/**
 * The words the engine writes (the event log, the journal, why something cannot be done right
 * now). Every sentence has a key in src/data/i18n/en.json, in the categories `log` and
 * `narrative`; the game sets the player's language with `setEngineText` and the engine writes in
 * it. Without it (tests, the balance script) the engine writes English. Texts are written when
 * they happen: a log entry keeps the language it was written in.
 *
 * Only words: nothing the simulation decides ever depends on them.
 */

export type TextTable = Record<string, Record<string, string>>;
export type TextParams = Record<string, string | number>;

const SOURCE: TextTable = en;
let table: TextTable | null = null;
let locale = 'en';

/** Sets the language the engine writes in (`null`: English). */
export function setEngineText(next: TextTable | null, nextLocale = 'en'): void {
  table = next;
  locale = nextLocale;
}

function lookup(t: TextTable | null, key: string): string | undefined {
  if (!t) return undefined;
  const dot = key.indexOf('.');
  const text = t[key.slice(0, dot)]?.[key.slice(dot + 1)];
  return text === '' ? undefined : text;
}

/** Whether the text exists (in English, the source). */
export function hasText(key: string): boolean {
  return lookup(SOURCE, key) !== undefined;
}

/**
 * A scenario's own text (`section` is `log` or `narrative`): the content's words, already in the
 * player's language. Falls back to the shared texts, then to the key.
 */
export function tell(
  story: TextTable | undefined,
  section: string,
  key: string,
  params?: TextParams,
): string {
  const own = story?.[section]?.[key];
  return own ? fill(own, params) : say(`${section}.${key}`, params);
}

/** The text for `key` in the engine's language, `{name}` placeholders filled in. */
export function say(key: string, params?: TextParams): string {
  return fill(lookup(table, key) ?? lookup(SOURCE, key) ?? key, params);
}

function fill(text: string, params?: TextParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in params ? String(params[name]) : all,
  );
}

/**
 * The English text of something written in the engine's language (`log.causeAccident` →
 * "an accident outside the shelter"), so figures gathered from every language agree.
 */
export function sourceText(text: string, category = 'log'): string {
  const own = table?.[category];
  if (!own) return text;
  const key = Object.keys(own).find((k) => own[k] === text);
  return (key && SOURCE[category]?.[key]) ?? text;
}

/** A number the way the engine's language writes it. */
export function num(n: number, digits?: number): string {
  return n.toLocaleString(locale === 'en' ? 'en-US' : locale === 'zh' ? 'zh-Hans' : locale, {
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: digits ?? 0,
  });
}

/** "a, b and c" in the engine's language. */
export function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return say('log.listAnd', {
    rest: items.slice(0, -1).join(say('log.listSeparator')),
    last: items.at(-1) ?? '',
  });
}

/** Lower-cases the first letter where the language does so mid-sentence. */
export function midSentence(name: string): string {
  return say('log.lowerNames') === 'yes' ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

/** Upper-cases the first letter (no change in scripts without case). */
export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
