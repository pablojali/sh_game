import type { EquipmentDefinition } from '../types/shelter.types.ts';
import type { EventDefinition } from '../types/event.types.ts';
import type {
  ScenarioDefinition,
  ScenarioSummary,
  SimulationConfig,
} from '../types/config.types.ts';
import type { RadioScript, SimulationContent } from '../types/simulation.types.ts';
import type { IntroSlide } from '../types/story.types.ts';
import { gameValues, type DataValues } from './files.ts';

/**
 * Assembles the JSON content into the typed bundle the engine runs on.
 * JSON imports are typed structurally by TypeScript (strings widen), so they are narrowed here;
 * the engine validates the bundle at game creation (engine/validateContent.ts).
 */
/** The data files of each playable scenario (see files.ts). */
const SCENARIO_FILES = {
  earthquake: {
    scenario: 'earthquake',
    events: 'earthquakeEvents',
    radio: 'earthquakeRadio',
    story: 'earthquakeStory',
    scenery: 'earthquakeScenery',
    intro: 'earthquakeIntro',
  },
} as const satisfies Record<string, Record<string, keyof DataValues>>;

/** `base` with `patch` laid over it: objects merged key by key, anything else replaced. */
export function mergeSettings<T>(base: T, patch: unknown): T {
  if (patch === undefined) return base;
  const isObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(base) || !isObject(patch)) return patch as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = mergeSettings(out[k], v);
  return out as T;
}

export function assembleContent(v: DataValues): {
  /** Playable content by scenario id (the first one is the default). */
  byScenario: Record<string, SimulationContent>;
  scenarios: ScenarioSummary[];
  /** Opening sequence by scenario id. */
  intro: Record<string, IntroSlide[]>;
} {
  const byScenario: Record<string, SimulationContent> = {};
  const intro: Record<string, IntroSlide[]> = {};
  for (const [id, files] of Object.entries(SCENARIO_FILES)) {
    const scenario = v[files.scenario] as unknown as ScenarioDefinition;
    byScenario[id] = {
      scenario,
      catalog: v.catalog as EquipmentDefinition[],
      events: v[files.events] as EventDefinition[],
      config: mergeSettings(v.simulationConfig as unknown as SimulationConfig, scenario.config),
      radio: v[files.radio] as RadioScript,
      story: v[files.story],
      scenery: v[files.scenery],
    };
    intro[id] = v[files.intro] as IntroSlide[];
  }
  return { byScenario, scenarios: v.scenarioIndex, intro };
}

const assembled = assembleContent(gameValues());

/** Playable content by scenario id. */
export const contentByScenario: Record<string, SimulationContent> = assembled.byScenario;

export const earthquakeContent = contentByScenario.earthquake as SimulationContent;

export const defaultContent = earthquakeContent;

/** Every disaster shown on the selection screen; only `available` ones have content. */
export const scenarioList: ScenarioSummary[] = assembled.scenarios;

/** A scenario's content; an unknown id (or none) gets the first scenario's. */
export const contentFor = (scenarioId: string): SimulationContent =>
  contentByScenario[scenarioId] ?? defaultContent;

/** Opening sequence shown when a new game starts, by scenario id. */
export const introByScenario: Record<string, IntroSlide[]> = assembled.intro;
