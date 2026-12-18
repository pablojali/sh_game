import { contentFor } from '@/data/content';
import { defaultPlan, sourceText } from '@/engine';
import type { SimulationState } from '@/types/simulation.types';

/**
 * How a game is being played, for the Studio's per-game statistics: the survivor chosen, the
 * equipment bought before the disaster, and the trips outside. Nothing about the player.
 */
export interface GameProfile {
  gender: 'male' | 'female';
  /** Equipment ids bought on the preparation page. */
  purchased: string[];
  spent: number;
  budget: number;
  trips: number;
  /** Trips the player chose (the rest were forced by running out of food or water). */
  voluntaryTrips: number;
  /** Voluntary trips by objective and by length in hours. */
  objectives: Record<string, number>;
  hours: Record<string, number>;
  /** Signals left outside for rescuers. */
  signals: number;
  /** Medical units used by hand. */
  medicalUses: number;
  health: number;
  /** What killed the survivor (games that ended in death). */
  cause: string | null;
}

const count = (into: Record<string, number>, key: string) => {
  into[key] = (into[key] ?? 0) + 1;
};

export function profileOf(state: SimulationState): GameProfile {
  const objectives: Record<string, number> = {};
  const hours: Record<string, number> = {};
  let voluntaryTrips = 0;
  let medicalUses = 0;
  for (const d of state.decisionHistory) {
    if (d.goOutside) {
      const plan = d.goOutside === true ? defaultPlan(contentFor(state.scenarioId)) : d.goOutside;
      voluntaryTrips += 1;
      count(objectives, plan.objective);
      count(hours, String(plan.hours));
    }
    medicalUses += d.useMedical ?? 0;
  }
  return {
    gender: state.character?.gender ?? 'male',
    purchased: [...state.setup.purchased].map(String).slice(0, 60),
    spent: Math.round(state.setup.spent),
    budget: Math.round(state.setup.initialBudget),
    trips: state.trips.count,
    voluntaryTrips,
    objectives,
    hours,
    signals: state.trips.signals ?? 0,
    medicalUses,
    health: Math.round(state.human.health),
    cause:
      state.status === 'deceased'
        ? state.human.causeOfDeath
          ? sourceText(state.human.causeOfDeath)
          : null
        : null,
  };
}

/** The profile of a serialised save, or null if it cannot be read. */
export function profileOfSave(data: string): GameProfile | null {
  try {
    return profileOf((JSON.parse(data) as { state: SimulationState }).state);
  } catch {
    return null;
  }
}
