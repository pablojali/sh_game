import { defaultContent as earthquake } from '../../data/content.ts';
import type { EarthquakeParameters } from '../../types/config.types.ts';
import type { EquipmentId } from '../../types/shelter.types.ts';
import type {
  DailyDecisions,
  SimulationContent,
  SimulationState,
} from '../../types/simulation.types.ts';
import { advance, createGame, setDecisions } from '../SimulationEngine.ts';

/**
 * The earthquake stretched to a year with a generous budget: engine tests exercise long-run
 * mechanics (seasons, wear, schedules) and a full kit, independent of the shipped difficulty.
 * No lockdown, so trips can be tested from the first day (see lockdown.test.ts for the rule).
 */
export const defaultContent: SimulationContent = (() => {
  const c = structuredClone(earthquake);
  c.scenario.durationDays = 365;
  c.scenario.defaultBudget = 20000;
  c.config.expedition.lockdownFraction = 0;
  c.config.radio.sweeps.firstDay = 45;
  c.config.radio.sweeps.gapDays = [40, 70];
  c.config.radio.drops.firstDay = 10;
  c.config.radio.drops.gapDays = [20, 40];
  return c;
})();

export const FULL_KIT: EquipmentId[] = [
  'solarPanels',
  'batteryStorage',
  'rainCollector',
  'medicalSupplies',
  'foodMedium',
  'waterMedium',
];

/** Content with random events disabled and a harmless earthquake, for isolated system tests. */
export function quietContent(patch?: (c: SimulationContent) => void): SimulationContent {
  const content = structuredClone(defaultContent);
  content.events = [];
  const quake = content.scenario.disaster as unknown as EarthquakeParameters;
  quake.severity = 0;
  quake.injuryChance = 0;
  quake.potableLossFraction = { min: 0, max: 0 };
  quake.foodLossFraction = { min: 0, max: 0 };
  quake.aftershocks.productivity = 0;
  patch?.(content);
  return content;
}

export function newGame(
  purchased: EquipmentId[] = FULL_KIT,
  decisions: Partial<DailyDecisions> = {},
  content: SimulationContent = defaultContent,
  seed = 42,
): SimulationState {
  return setDecisions(createGame({ seed, purchased }, content), decisions, content);
}

export function run(
  state: SimulationState,
  hours: number,
  content: SimulationContent = defaultContent,
): SimulationState {
  return advance(state, hours, content).state;
}

/** Advances hour by hour, calling `each` after every hour. */
export function runHourly(
  state: SimulationState,
  hours: number,
  content: SimulationContent,
  each: (s: SimulationState, prev: SimulationState) => void,
): SimulationState {
  let s = state;
  for (let i = 0; i < hours && s.status === 'running'; i++) {
    const prev = s;
    s = advance(s, 1, content).state;
    each(s, prev);
  }
  return s;
}
