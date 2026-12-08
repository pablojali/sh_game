import type { ActivityLevel, HumanState, SleepPriority } from './human.types.ts';
import type { EquipmentDefinition, EquipmentId, ShelterState } from './shelter.types.ts';
import type { ResourceState } from './resource.types.ts';
import type { EventDefinition, EventLogEntry } from './event.types.ts';
import type { ScenarioDefinition, SimulationConfig } from './config.types.ts';

export type HeatingLevel = 'off' | 'low' | 'medium' | 'high';
export type VentilationLevel = 'off' | 'low' | 'high';
export type MaintenanceTarget = EquipmentId | 'structure' | 'none';

/** The player's standing orders. They apply from the next simulated hour until changed. */
export interface DailyDecisions {
  /** Fraction of a normal daily food ration. */
  foodRation: number;
  /** Litres of drinking water per day. */
  waterRationL: number;
  activity: ActivityLevel;
  sleep: SleepPriority;
  heating: HeatingLevel;
  ventilation: VentilationLevel;
  maintenanceTarget: MaintenanceTarget;
}

export interface DecisionRecord {
  tick: number;
  decisions: DailyDecisions;
}

/** `rescued` counts as a win: the survivor was evacuated before the year was over. */
export type GameStatus = 'running' | 'survived' | 'rescued' | 'deceased';

/** A forced trip outside the shelter (food or water ran out). */
export interface ExpeditionState {
  /** What ran out. */
  reason: 'food' | 'water' | 'both';
  departedTick: number;
  returnTick: number;
}

export interface WeatherState {
  /** Survival day index (0-based) the weather applies to. */
  dayIndex: number;
  /** 0–1 share of clear sky. */
  sunlight: number;
  /** Daily mean outside air temperature, °C. */
  outsideMeanC: number;
  /** Soil temperature around the shelter, °C. */
  groundC: number;
}

export interface ShelterSetup {
  initialBudget: number;
  spent: number;
  purchased: EquipmentId[];
}

/** Complete, serialisable game state. Everything the engine needs lives here. */
export interface SimulationState {
  schemaVersion: number;
  scenarioId: string;
  seed: number;
  /** Current state of the seeded event RNG stream. */
  rngState: number;
  /** Hours elapsed since the disaster. */
  tick: number;
  status: GameStatus;
  setup: ShelterSetup;
  human: HumanState;
  shelter: ShelterState;
  resources: ResourceState;
  decisions: DailyDecisions;
  decisionHistory: DecisionRecord[];
  weather: WeatherState;
  events: EventLogEntry[];
  nextEventSeq: number;
  /** eventId → first tick at which it may fire again. */
  eventCooldowns: Record<string, number>;
  /** Random events already fired on the current day: [dayIndex, count]. */
  randomEventsToday: [number, number];
  /** Threshold notice flags, so warnings are logged once per crossing. */
  notices: Record<string, boolean>;
  /** Present while the survivor is outside the shelter. */
  expedition: ExpeditionState | null;
  /** Trips made so far, and the earliest tick for the next one. */
  trips: { count: number; nextAllowedTick: number };
  disaster: {
    aftershocks: number;
    lastAftershockTick: number | null;
  };
}

/** All static content the engine runs on. Swap it to change scenario or tuning. */
export interface SimulationContent {
  scenario: ScenarioDefinition;
  catalog: EquipmentDefinition[];
  events: EventDefinition[];
  config: SimulationConfig;
}

/** Result of advancing the simulation. */
export interface AdvanceResult {
  state: SimulationState;
  hoursProcessed: number;
  /** Set when advancement stopped early (critical event or game over). */
  interruptedBy: 'critical-event' | 'game-over' | null;
}
