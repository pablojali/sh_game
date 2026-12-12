import type { DataValues } from '@/data/files';
import {
  bundleSource,
  contentOverrideId,
  contentPath,
  loadContentShipped,
  type ContentBundle,
} from '@/i18n/content';
import { loadShipped, overrideId, SOURCE } from '@/i18n/i18n';
import type { Locale, Messages } from '@/i18n/locales';

/** Names of the categories (the first part of every key); an unknown one shows its id. */
const CATEGORY_NAMES: Record<string, string> = {
  common: 'Common',
  app: 'Title',
  home: 'Home',
  newGame: 'New game',
  prepare: 'Prepare',
  account: 'Account',
  cloud: 'Cloud backup',
  sync: 'Sync status',
  privacy: 'Privacy',
  achievements: 'Achievements',
  notFound: 'Not found',
  game: 'Game screen',
  clock: 'Clock',
  survivor: 'Survivor',
  shelter: 'Shelter',
  resources: 'Resources',
  orders: 'Orders',
  radio: 'Radio',
  trip: 'Trips',
  story: 'Story',
  journal: 'Journal',
  ads: 'Ads',
  view: 'Shelter view',
  log: 'Event log',
  narrative: 'Journal narrative',
  comms: 'Radio transmitter',
  map: 'Exploration map',
};

/** Names of the data files whose texts a content bundle holds. */
const FILE_NAMES: Record<string, string> = {
  scenarioIndex: 'Scenario list',
  catalog: 'Equipment',
  simulationConfig: 'Orders & finds',
  ads: 'Trip screen & ads',
  characters: 'Characters',
  earthquake: 'Scenario',
  earthquakeEvents: 'Random events',
  earthquakeIntro: 'Intro',
  earthquakeRadio: 'Radio',
  earthquakeStory: 'Log & journal',
};

/** One set of texts the Studio translates: the interface, or the data of a Development tab. */
export interface TextSet {
  id: string;
  kicker: string;
  title: string;
  help: string;
  /** English, by category. */
  source: Messages;
  /** English is edited here (the interface) or in the data sections (content). */
  sourceEditable: boolean;
  overrideId: (l: Locale) => string;
  /** File of a language, under src/data. */
  path: (l: Locale) => string;
  categoryName: (c: string) => string;
  csvName: string;
  applied: string;
}

export const UI_TEXTS: TextSet = {
  id: 'ui',
  kicker: 'Global · Texts · src/data/i18n/<language>.json',
  title: 'Interface & log',
  help: 'Every text of the interface has a key; English is the source and each language translates it. An empty translation shows the English text. Keep the {placeholders} as they are. Export the CSV for translators (one column per language) and import it back. The texts of equipment, events, radio and intro are translated in Translations, in the tab they belong to (Global or the scenario).',
  source: SOURCE,
  sourceEditable: true,
  overrideId,
  path: (l) => `i18n/${l}.json`,
  categoryName: (c) => CATEGORY_NAMES[c] ?? c,
  csvName: 'shelter-texts.csv',
  applied: 'Applied in this browser: the game shows these texts now.',
};

/** The texts of a Development tab's data files (`global`, or a scenario). */
export function contentTexts(bundle: ContentBundle, values: DataValues, tab: string): TextSet {
  return {
    id: bundle,
    kicker: `${tab} · Texts · src/data/i18n/${bundle}/<language>.json`,
    title: 'Translations',
    help: `The texts of this tab's files in every language. English is the data itself: change it in the file's own section. Keys are where the text is (list items by id, else by position: moving an item keeps the translation of the old position). An empty translation shows the English text; keep the {placeholders} as they are.`,
    source: bundleSource(bundle, values),
    sourceEditable: false,
    overrideId: (l) => contentOverrideId(bundle, l),
    path: (l) => contentPath(bundle, l),
    categoryName: (c) => FILE_NAMES[c] ?? c,
    csvName: `shelter-texts-${bundle}.csv`,
    applied: 'Applied in this browser: reload the game (or start a new one) to see them.',
  };
}

/** A set's texts in a language as the project ships them. */
export function loadSetShipped(id: string, l: Locale): Promise<Messages> {
  return id === 'ui' ? loadShipped(l) : loadContentShipped(id as ContentBundle, l);
}
