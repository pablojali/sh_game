import { dataValues, setLocalizer, type DataFileId, type DataValues } from '@/data/files';
import { readOverrides } from '@/data/overrides';
import { SOURCE_LOCALE, type Locale, type Messages } from './locales';

/**
 * Translations of the data files (equipment, events, radio, intro…). The files themselves stay in
 * English: they are the source. Each language has, per bundle, a file
 * `src/data/i18n/<bundle>/<language>.json` of `{ fileId: { key: text } }`, where the key is the
 * path of the text in the data file (list items by their `id`, else their position). The game
 * runs on the data with those texts put in; anything untranslated stays in English.
 *
 * Bundles follow the Studio's Development tabs: `global` for what every scenario shares, and one
 * per scenario for its own texts.
 */

export const CONTENT_BUNDLES = {
  global: ['scenarioIndex', 'catalog', 'simulationConfig', 'ads', 'characters'],
  earthquake: [
    'earthquake',
    'earthquakeEvents',
    'earthquakeIntro',
    'earthquakeRadio',
    'earthquakeStory',
  ],
} as const satisfies Record<string, readonly DataFileId[]>;

export type ContentBundle = keyof typeof CONTENT_BUNDLES;
export const CONTENT_BUNDLE_IDS = Object.keys(CONTENT_BUNDLES) as ContentBundle[];

/** Where the texts of each file are (`*` is any list item or key). Everything else is data. */
export const TEXT_FIELDS: Partial<Record<DataFileId, string[]>> = {
  scenarioIndex: ['*.name', '*.tagline'],
  catalog: ['*.name', '*.description', '*.effects.*', '*.limitations.*'],
  simulationConfig: [
    'decisionOptions.*.*.label',
    'expedition.salvage.items.*.name',
    'expedition.reliefCrate.rations.name',
  ],
  ads: [
    'tripScreen.title',
    'tripScreen.lines.*',
    'tripScreen.returningTitle',
    'tripScreen.returningText',
    'tripScreen.videoButton',
    'tripScreen.rewardText',
    'tripScreen.claimedText',
    'banner.promos.*.title',
    'banner.promos.*.text',
    'banner.promos.*.cta',
    'rewarded.houseTitle',
    'rewarded.houseText',
    'rewarded.claimLabel',
  ],
  characters: ['*.role'],
  earthquake: ['name', 'description'],
  earthquakeEvents: ['*.title', '*.message', '*.effect.name'],
  earthquakeIntro: ['*.text'],
  earthquakeStory: ['log.*', 'narrative.*'],
  earthquakeRadio: [
    'places.*',
    'sweepAnnounce.*',
    'sweepToday.*',
    'dropAnnounce.*',
    'chatter.*',
    'forecastRain.*',
    'forecastDry.*',
    'lockdownLifted',
    'situation.*.*.text',
    'personal.*',
    'comms.answers.*.*',
    'comms.groups.*.name',
    'comms.groups.*.text',
    'comms.relaySweep.*',
    'comms.relayRepeat.*',
  ],
};

type Texts = Record<string, string>;

const matches = (pattern: string[], path: string[]) =>
  pattern.length === path.length && pattern.every((p, i) => p === '*' || p === path[i]);

/** Walks the strings of a value: `path` matches the patterns, `key` names it in translations. */
function walk(
  value: unknown,
  path: string[],
  key: string[],
  visit: (path: string[], key: string, text: string) => string | undefined,
): unknown {
  if (typeof value === 'string') return visit(path, key.join('.'), value) ?? value;
  if (Array.isArray(value))
    return value.map((item: unknown, i) => {
      const id = (item as { id?: unknown } | null)?.id;
      return walk(
        item,
        [...path, String(i)],
        [...key, typeof id === 'string' ? id : String(i)],
        visit,
      );
    });
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, walk(v, [...path, k], [...key, k], visit)]),
    );
  return value;
}

function patternsOf(file: DataFileId): string[][] {
  return (TEXT_FIELDS[file] ?? []).map((p) => p.split('.'));
}

/** The English texts of a data file, by key. */
export function textsOf(file: DataFileId, value: unknown): Texts {
  const patterns = patternsOf(file);
  const out: Texts = {};
  walk(value, [], [], (path, key, text) => {
    if (text.trim() && patterns.some((p) => matches(p, path))) out[key] = text;
    return undefined;
  });
  return out;
}

/** The file with its texts replaced by the translations given (others left in English). */
export function localizeFile<T>(file: DataFileId, value: T, table: Texts | undefined): T {
  if (!table) return value;
  const patterns = patternsOf(file);
  return walk(value, [], [], (path, key, text) => {
    const translated = table[key];
    return translated?.trim() && patterns.some((p) => matches(p, path)) ? translated : text;
  }) as T;
}

/** The English source of a bundle: `{ fileId: { key: text } }`. */
export function bundleSource(bundle: ContentBundle, values: DataValues = dataValues()): Messages {
  return Object.fromEntries(CONTENT_BUNDLES[bundle].map((f) => [f, textsOf(f, values[f])]));
}

export const contentOverrideId = (bundle: ContentBundle, l: Locale) => `i18n:${bundle}:${l}`;
export const contentPath = (bundle: ContentBundle, l: Locale) => `i18n/${bundle}/${l}.json`;

const STUDIO = typeof __STUDIO__ !== 'undefined' && __STUDIO__;

const loaders = import.meta.glob<{ default: Messages }>('../data/i18n/*/*.json');

/** A bundle's translations into a language as the project ships them. */
export async function loadContentShipped(bundle: ContentBundle, l: Locale): Promise<Messages> {
  if (l === SOURCE_LOCALE) return {};
  const load = loaders[`../data/i18n/${bundle}/${l}.json`];
  return load ? (await load()).default : {};
}

let tables: Partial<Record<ContentBundle, Messages>> = {};

/** Loads the translations of every bundle for a language (with this browser's Studio edits). */
export async function loadContentTexts(l: Locale): Promise<void> {
  const overrides = STUDIO ? readOverrides() : {};
  const list = await Promise.all(
    CONTENT_BUNDLE_IDS.map(async (b) => {
      const own = overrides[contentOverrideId(b, l)];
      const table =
        own && typeof own === 'object' ? (own as Messages) : await loadContentShipped(b, l);
      return [b, table] as const;
    }),
  );
  tables = Object.fromEntries(list);
  setLocalizer(localize);
}

/**
 * The data in the current language. The game reads it when it starts (src/data/files.ts
 * `gameValues`): a change of language reloads the page.
 */
function localize(values: DataValues): DataValues {
  const out = { ...values } as Record<DataFileId, unknown>;
  for (const bundle of CONTENT_BUNDLE_IDS)
    for (const file of CONTENT_BUNDLES[bundle])
      out[file] = localizeFile(file, values[file], tables[bundle]?.[file]);
  return out as DataValues;
}
