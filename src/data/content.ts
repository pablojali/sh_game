import type { EquipmentDefinition } from '../types/shelter.types.ts';
import type { EventDefinition } from '../types/event.types.ts';
import type {
  ScenarioDefinition,
  ScenarioSummary,
  SimulationConfig,
} from '../types/config.types.ts';
import type { RadioScript, SimulationContent } from '../types/simulation.types.ts';
import type { IntroSlide } from '../types/story.types.ts';
import scenarioIndex from './scenarios/index.json' with { type: 'json' };
import earthquake from './scenarios/earthquake.json' with { type: 'json' };
import catalog from './equipment/catalog.json' with { type: 'json' };
import earthquakeEvents from './events/earthquake-events.json' with { type: 'json' };
import simulationConfig from './config/simulation-config.json' with { type: 'json' };
import earthquakeIntro from './intro/earthquake.json' with { type: 'json' };
import earthquakeRadio from './radio/earthquake-radio.json' with { type: 'json' };

/**
 * Assembles the JSON content into the typed bundle the engine runs on.
 * JSON imports are typed structurally by TypeScript (strings widen), so they are narrowed here;
 * the engine validates the bundle at game creation (engine/validateContent.ts).
 */
export const earthquakeContent: SimulationContent = {
  scenario: earthquake as ScenarioDefinition,
  catalog: catalog as EquipmentDefinition[],
  events: earthquakeEvents as EventDefinition[],
  config: simulationConfig as unknown as SimulationConfig,
  radio: earthquakeRadio as RadioScript,
};

export const defaultContent = earthquakeContent;

/** Every disaster shown on the selection screen; only `available` ones have content. */
export const scenarioList: ScenarioSummary[] = scenarioIndex;

/** Playable content by scenario id. */
export const contentByScenario: Record<string, SimulationContent> = {
  earthquake: earthquakeContent,
};

/** Opening sequence shown when a new game starts, by scenario id. */
export const introByScenario: Record<string, IntroSlide[]> = {
  earthquake: earthquakeIntro as IntroSlide[],
};
