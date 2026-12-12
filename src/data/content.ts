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
export function assembleContent(v: DataValues): {
  earthquake: SimulationContent;
  scenarios: ScenarioSummary[];
  intro: IntroSlide[];
} {
  return {
    earthquake: {
      scenario: v.earthquake as ScenarioDefinition,
      catalog: v.catalog as EquipmentDefinition[],
      events: v.earthquakeEvents as EventDefinition[],
      config: v.simulationConfig as unknown as SimulationConfig,
      radio: v.earthquakeRadio as RadioScript,
      story: v.earthquakeStory,
      scenery: v.earthquakeScenery,
    },
    scenarios: v.scenarioIndex,
    intro: v.earthquakeIntro as IntroSlide[],
  };
}

const assembled = assembleContent(gameValues());

export const earthquakeContent: SimulationContent = assembled.earthquake;

export const defaultContent = earthquakeContent;

/** Every disaster shown on the selection screen; only `available` ones have content. */
export const scenarioList: ScenarioSummary[] = assembled.scenarios;

/** Playable content by scenario id. */
export const contentByScenario: Record<string, SimulationContent> = {
  earthquake: earthquakeContent,
};

/** Opening sequence shown when a new game starts, by scenario id. */
export const introByScenario: Record<string, IntroSlide[]> = {
  earthquake: assembled.intro,
};
