import type { DataFileId } from '@/data/files';
import type { ContentBundle } from '@/i18n/content';
import type { JsonPath } from './json';

/** Where a section lives in Development: shared by every scenario, or one scenario's own. */
export type Scope = 'global' | string;

export interface Section {
  id: string;
  /** `global`, or the id of the scenario the file belongs to. */
  scope: Scope;
  group: string;
  label: string;
  file: DataFileId;
  /** Parts of the file shown (the whole file when absent). */
  focus?: JsonPath[];
  help: string;
  extra?: 'crateOdds' | 'adsPreview';
  /** The tab's translations (every language) instead of a file's form. */
  translations?: ContentBundle;
}

export const SECTIONS: Section[] = [
  {
    id: 'intro',
    scope: 'earthquake',
    group: 'Texts',
    label: 'Intro',
    file: 'earthquakeIntro',
    help: 'The narrated opening of a new game: one slide per entry. Speaker is who says it (their avatar), image the tall picture beside the text; with no image the drawn scene is shown.',
  },
  {
    id: 'radio',
    scope: 'earthquake',
    group: 'Texts',
    label: 'Radio',
    file: 'earthquakeRadio',
    help: 'Broadcasts, survivor chatter and family messages. Chatter and family lines are dealt from a shuffled deck, so a game only uses some of them. Each situation report picks who reads it; Voices picks who reads every other kind of message (and who knocks on the hatch at the end).',
  },
  {
    id: 'story',
    scope: 'earthquake',
    group: 'Texts',
    label: 'Log & journal',
    file: 'earthquakeStory',
    help: 'What the event log and the journal say about this scenario: the quake and its shocks, injuries and lost supplies, the rescue at the end. Words in {braces} are filled in by the game and must stay. The rest of the log and journal is shared by every scenario (Global, Texts).',
  },
  {
    id: 'scenery',
    scope: 'earthquake',
    group: 'Media',
    label: 'Visuals',
    file: 'earthquakeScenery',
    help: 'What shows at each moment of the game: a scene photo or a video from the library (Global, Media, Library), or nothing for the drawn scene. opening: a video played full screen, with its sound, when a new game starts, before the anchor tells what happened (Skip goes straight to the story). extraction: the rescue at the hatch on the last day. hatch: the lockdown is over. outside: forced to go out. cache, supplies, scraps: back from a trip with something. nothing, injured, rescued, killed: the other ways a trip ends. A video picked for a popup plays silently, looped, across its top.',
  },
  {
    id: 'events',
    scope: 'earthquake',
    group: 'Texts',
    label: 'Random events',
    file: 'earthquakeEvents',
    help: 'Things that can happen in the shelter: their texts, odds and effects.',
  },
  {
    id: 'trip',
    scope: 'global',
    group: 'Texts',
    label: 'Trip screen',
    file: 'ads',
    focus: [['tripScreen']],
    help: 'The waiting screen while the survivor is outside. The lines advance as the search goes on.',
  },
  {
    id: 'characters',
    scope: 'global',
    group: 'Media',
    label: 'Characters',
    file: 'characters',
    help: 'Who speaks in popups and on the radio: the name and role under the portrait, and the avatar. + Add item creates a new character; give it an id (lowercase, e.g. mayor) and pick its avatar, then choose it as the speaker of intro slides, radio reports or radio voices. Changing an id leaves the texts that used the old one without a speaker.',
  },
  {
    id: 'equipment',
    scope: 'global',
    group: 'Shelter',
    label: 'Equipment',
    file: 'catalog',
    help: 'Everything that can be bought before the disaster: names, descriptions, prices and parameters. Ids must stay as they are.',
  },
  {
    id: 'scenario',
    scope: 'earthquake',
    group: 'Scenario',
    label: 'Scenario settings',
    file: 'earthquake',
    help: 'Length, budget, climate, the starting shelter and the damage of the main shock.',
  },
  {
    id: 'scenarios',
    scope: 'global',
    group: 'Shelter',
    label: 'Scenario list',
    file: 'scenarioIndex',
    help: 'The cards on the new-game screen. Only available ones can be played.',
  },
  {
    id: 'trips',
    scope: 'global',
    group: 'Rewards',
    label: 'Trips outside',
    file: 'simulationConfig',
    focus: [
      ['expedition', 'durations'],
      ['expedition', 'returnByHour'],
      ['expedition', 'carryKg'],
      ['expedition', 'supplies'],
      ['expedition', 'objectives'],
      ['expedition', 'signals'],
      ['expedition', 'incidents'],
    ],
    help: 'Trip lengths the player can choose (hours), the hour trips should be back by, the backpack (kg) and the water and food ration every trip takes. Objectives multiply the outcome weights (cache, supplies, scraps, nothing, injured, rescued, killed), the chance of finding equipment and of radios among the finds, and the hourly chance of finding signs of the rescue teams. Signals: rescue weight each signal left outside adds to later trips.',
  },
  {
    id: 'rewards',
    scope: 'global',
    group: 'Rewards',
    label: 'Finds & relief crate',
    file: 'simulationConfig',
    focus: [
      ['expedition', 'salvage'],
      ['expedition', 'reliefCrate'],
    ],
    help: 'What can be found outside (weight = how often, kg = room it takes in the pack) and the rations in the video relief crate. The crate picks among the finds that would help right now, or the rations.',
    extra: 'crateOdds',
  },
  {
    id: 'ads',
    scope: 'global',
    group: 'Ads',
    label: 'Banner & video',
    file: 'ads',
    focus: [['waitMs'], ['banner'], ['rewarded'], ['admob']],
    help: 'Wait is how long the trip screen holds the game. Banner mode: house (our promos) or html (any code, run in a sandboxed frame). Video mode: off (no video button), house (our own clip: its title and text play for minMs, then the reward), video (a file URL: the reward comes when it has played to the end) or html (code that posts "shelter:reward" to its parent; nothing else grants the reward). No ads are shown offline. AdMob: the Android app only (the web keeps the house ads); its banner and rewarded video replace the house ones, which come back when AdMob has no ad. live off = Google test ads (keep it off while the app is only for testers: their clicks on real ads count as invalid); turn it on once the app is on Google Play.',
    extra: 'adsPreview',
  },
  {
    id: 'balance',
    scope: 'global',
    group: 'Balance',
    label: 'Simulation config',
    file: 'simulationConfig',
    help: 'Every tuning number of the simulation: body, power, weather, trips, radio. Small changes have big effects.',
  },
  {
    id: 'translations',
    scope: 'global',
    group: 'Texts',
    label: 'Translations',
    file: 'catalog',
    translations: 'global',
    help: 'Equipment, scenario list, orders, finds, trip screen, ads and character roles in every language.',
  },
  {
    id: 'earthquake-translations',
    scope: 'earthquake',
    group: 'Texts',
    label: 'Translations',
    file: 'earthquake',
    translations: 'earthquake',
    help: 'The intro, radio, random events and scenario texts in every language.',
  },
];

/** The first section of a scope (where Development opens on it). */
export function firstSection(scope: Scope): string {
  return SECTIONS.find((s) => s.scope === scope)?.id ?? 'balance';
}

/** Fixed choices for some fields, by key name (and parent key where it matters). */
export function choicesFor(path: JsonPath): string[] | undefined {
  const key = path.at(-1);
  const parent = path.at(-2);
  if (key === 'mode' && parent === 'banner') return ['house', 'html'];
  if (key === 'mode' && parent === 'rewarded') return ['off', 'house', 'video', 'html'];
  return undefined;
}

/** Fields holding code. */
export const isCode = (path: JsonPath) => path.at(-1) === 'html';
