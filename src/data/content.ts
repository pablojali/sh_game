import type { EquipmentDefinition } from '../types/shelter.types.ts';
import type { EventDefinition } from '../types/event.types.ts';
import type { ScenarioDefinition, SimulationConfig } from '../types/config.types.ts';
import type { SimulationContent } from '../types/simulation.types.ts';
import earthquake from './scenarios/earthquake.json' with { type: 'json' };
import catalog from './equipment/catalog.json' with { type: 'json' };
import earthquakeEvents from './events/earthquake-events.json' with { type: 'json' };
import simulationConfig from './config/simulation-config.json' with { type: 'json' };

/**
 * Assembles the JSON content into the typed bundle the engine runs on.
 * JSON imports are typed structurally by TypeScript (strings widen), so they are narrowed here;
 * the engine validates the bundle at game creation (engine/validateContent.ts).
 */
export const earthquakeContent: SimulationContent = {
  scenario: earthquake as ScenarioDefinition,
  catalog: catalog as EquipmentDefinition[],
  events: earthquakeEvents as EventDefinition[],
  config: simulationConfig as SimulationConfig,
};

export const defaultContent = earthquakeContent;
