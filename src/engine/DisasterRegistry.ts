import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import type { RandomGenerator } from './RandomGenerator.ts';
import type { TimeInfo } from './TimeEngine.ts';
import { earthquakeModule } from './EarthquakeEngine.ts';

/**
 * A disaster scenario plugs into the simulation through this interface.
 * New disasters (tsunami, meteor strike…) add a module here; the core engine does not change.
 */
export interface DisasterModule {
  type: string;
  /** Log event ids that shake the shelter picture (the impact and its echoes). */
  shakes: readonly string[];
  /** Applies the initial impact at tick 0. Mutates the draft. */
  applyInitialImpact(
    draft: SimulationState,
    content: SimulationContent,
    rng: RandomGenerator,
  ): LogDraft[];
  /** Ongoing hazards (aftershocks, rising water…). Mutates the draft. */
  stepHour(
    draft: SimulationState,
    content: SimulationContent,
    rng: RandomGenerator,
    time: TimeInfo,
  ): LogDraft[];
}

const registry: Record<string, DisasterModule> = {
  [earthquakeModule.type]: earthquakeModule,
};

export function getDisasterModule(type: string): DisasterModule {
  const module = registry[type];
  if (!module) throw new Error(`No disaster module registered for "${type}"`);
  return module;
}

/** Whether a log event of this scenario shakes the shelter (none for an unknown disaster). */
export function shakesShelter(type: string, eventId: string): boolean {
  return registry[type]?.shakes.includes(eventId) ?? false;
}
