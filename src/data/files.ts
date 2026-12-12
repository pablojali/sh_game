import scenarioIndex from './scenarios/index.json' with { type: 'json' };
import earthquake from './scenarios/earthquake.json' with { type: 'json' };
import catalog from './equipment/catalog.json' with { type: 'json' };
import earthquakeEvents from './events/earthquake-events.json' with { type: 'json' };
import simulationConfig from './config/simulation-config.json' with { type: 'json' };
import earthquakeIntro from './intro/earthquake.json' with { type: 'json' };
import earthquakeRadio from './radio/earthquake-radio.json' with { type: 'json' };
import ads from './ads/ads.json' with { type: 'json' };
import characters from './characters/characters.json' with { type: 'json' };
import earthquakeStory from './story/earthquake-story.json' with { type: 'json' };
import earthquakeScenery from './story/earthquake-scenery.json' with { type: 'json' };
import { readOverrides } from './overrides.ts';

/**
 * Every editable data file, as shipped in the project. The Studio edits these; `dataValues()`
 * gives what the game actually runs on (the shipped file, or this browser's override of it).
 */
export const DATA_FILES = {
  scenarioIndex: { path: 'scenarios/index.json', value: scenarioIndex },
  earthquake: { path: 'scenarios/earthquake.json', value: earthquake },
  catalog: { path: 'equipment/catalog.json', value: catalog },
  earthquakeEvents: { path: 'events/earthquake-events.json', value: earthquakeEvents },
  simulationConfig: { path: 'config/simulation-config.json', value: simulationConfig },
  earthquakeIntro: { path: 'intro/earthquake.json', value: earthquakeIntro },
  earthquakeRadio: { path: 'radio/earthquake-radio.json', value: earthquakeRadio },
  earthquakeStory: { path: 'story/earthquake-story.json', value: earthquakeStory },
  earthquakeScenery: { path: 'story/earthquake-scenery.json', value: earthquakeScenery },
  ads: { path: 'ads/ads.json', value: ads },
  characters: { path: 'characters/characters.json', value: characters },
};

export type DataFileId = keyof typeof DATA_FILES;
export type DataValues = { [K in DataFileId]: (typeof DATA_FILES)[K]['value'] };

/** Studio build or dev server (false in the public game, and in scripts run by Node). */
const STUDIO = typeof __STUDIO__ !== 'undefined' && __STUDIO__;

export const DATA_FILE_IDS = Object.keys(DATA_FILES) as DataFileId[];

export function shippedValues(): DataValues {
  return Object.fromEntries(DATA_FILE_IDS.map((id) => [id, DATA_FILES[id].value])) as DataValues;
}

/** The shipped files with this browser's Studio overrides on top. */
export function dataValues(): DataValues {
  // The public game always runs on the shipped files.
  const overrides = STUDIO ? readOverrides() : {};
  return Object.fromEntries(
    DATA_FILE_IDS.map((id) => [id, id in overrides ? overrides[id] : DATA_FILES[id].value]),
  ) as DataValues;
}

/** Ids of the files this browser has overridden. */
export function overriddenIds(): DataFileId[] {
  const overrides = STUDIO ? readOverrides() : {};
  return DATA_FILE_IDS.filter((id) => id in overrides);
}

let localizer: ((values: DataValues) => DataValues) | null = null;

/** Puts the current language's texts into the data (set by src/i18n/content.ts). */
export function setLocalizer(fn: ((values: DataValues) => DataValues) | null): void {
  localizer = fn;
}

/** What the game runs on: `dataValues()` in the player's language. */
export function gameValues(): DataValues {
  const values = dataValues();
  return localizer ? localizer(values) : values;
}
