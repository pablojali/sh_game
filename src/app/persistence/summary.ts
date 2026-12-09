import { deserializeGame } from '@/engine';
import { dataValues } from '@/data/files';
import type { SimulationState } from '@/types/simulation.types';
import type { SessionSummary } from './types';

interface ScenarioCard {
  id: string;
  difficulty: number;
}

/** What the save list and statistics show about a game. */
export function summarize(state: SimulationState): SessionSummary {
  const scenarios = dataValues().scenarioIndex as ScenarioCard[];
  return {
    scenarioId: state.scenarioId,
    difficulty: scenarios.find((s) => s.id === state.scenarioId)?.difficulty ?? 1,
    status: state.status,
    day: Math.floor(state.tick / 24) + 1,
    health: Math.round(state.human.health),
    trips: state.trips.count,
  };
}

/** The summary of a serialised save, or null if it cannot be read. */
export function summarizeRaw(raw: string): SessionSummary | null {
  try {
    return summarize(deserializeGame(raw).state);
  } catch {
    return null;
  }
}

/** Whether two saves are of the same game (same scenario and seed), at any point of it. */
export function sameGame(a: string, b: string): boolean {
  try {
    const x = (JSON.parse(a) as { state: SimulationState }).state;
    const y = (JSON.parse(b) as { state: SimulationState }).state;
    return x.scenarioId === y.scenarioId && x.seed === y.seed;
  } catch {
    return a === b;
  }
}
