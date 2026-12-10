import type { ActivityLevel, HumanState, SleepPriority } from './human.types.ts';
import type { EquipmentDefinition, EquipmentId, ShelterState } from './shelter.types.ts';
import type { ResourceState } from './resource.types.ts';
import type { EventDefinition, EventLogEntry } from './event.types.ts';
import type { ScenarioDefinition, SimulationConfig } from './config.types.ts';
import type { JournalState } from './journal.types.ts';
import type { SpeakerId } from './story.types.ts';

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
  /**
   * The crank lantern, once one was found on a trip: lit or put out. Lit, it lights the shelter
   * without power (absent in older saves: lit).
   */
  lantern?: boolean;
}

export interface DecisionRecord {
  tick: number;
  decisions: DailyDecisions;
  /** The player sent the survivor outside at this tick. */
  goOutside?: boolean;
  /** Medical units the player used by hand at this tick. */
  useMedical?: number;
  /** The player watched the optional video during a trip: a relief crate on the way back. */
  tripBonus?: boolean;
  /** The player cranked the lantern at this tick. */
  crankLantern?: boolean;
}

/** `rescued` counts as a win: the survivor was evacuated before the year was over. */
export type GameStatus = 'running' | 'survived' | 'rescued' | 'deceased';

/** A window of survival days [fromDay, toDay] (inclusive, 0-based day indices). */
export interface DayWindow {
  fromDay: number;
  toDay: number;
}

export interface RadioState {
  /** Rescue sweeps announced on the radio. */
  knownSweeps: DayWindow[];
  /** Supply drops announced on the radio. */
  knownDrops: DayWindow[];
  /** Number of broadcasts received. */
  messagesHeard: number;
  /** Situation reports read so far (their position in the scenario's list). Absent in old saves. */
  reportsHeard?: number;
}

/** A forced trip outside the shelter (food or water ran out). */
export interface ExpeditionState {
  /** What ran out, or `voluntary` when the player chose to go out. */
  reason: 'food' | 'water' | 'both' | 'voluntary';
  departedTick: number;
  returnTick: number;
  /** A relief crate waits on the way back (the reward of the optional video). */
  bonus?: boolean;
  /** Left after the safe hour: more likely to get hurt or killed. */
  late?: boolean;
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

export type Gender = 'male' | 'female';

/** Who the survivor is, chosen at the start. */
export interface CharacterState {
  gender: Gender;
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
  /** What the radio has told the survivor (announced windows, in survival day indices). */
  radio: RadioState;
  /** Trips made so far, and the earliest tick for the next one. */
  trips: { count: number; nextAllowedTick: number };
  disaster: {
    aftershocks: number;
    lastAftershockTick: number | null;
  };
  /** The personal journal: a page every third day. Absent in saves from before it existed. */
  journal?: JournalState;
  /** The survivor chosen at the start. Absent in saves from before the choice: a man. */
  character?: CharacterState;
}

/** All static content the engine runs on. Swap it to change scenario or tuning. */
export interface SimulationContent {
  scenario: ScenarioDefinition;
  catalog: EquipmentDefinition[];
  events: EventDefinition[];
  config: SimulationConfig;
  radio: RadioScript;
}

/** Radio texts for a scenario. `{from}`, `{to}` and `{place}` are filled in by the engine. */
export interface SituationReport {
  speaker: SpeakerId;
  /** An emergency bulletin rather than an everyday situation report (only the title changes). */
  bulletin: boolean;
  text: string;
}

/** Who reads each kind of scripted message: character ids. */
export interface RadioVoices {
  lockdownLifted: SpeakerId;
  sweepAnnounce: SpeakerId;
  sweepToday: SpeakerId;
  dropAnnounce: SpeakerId;
  forecast: SpeakerId;
  chatter: SpeakerId;
  personal: SpeakerId;
  /** The soldier at the hatch when the scenario ends. */
  rescue: SpeakerId;
}

export interface RadioScript {
  places: string[];
  sweepAnnounce: string[];
  sweepToday: string[];
  dropAnnounce: string[];
  chatter: string[];
  /** Missing people and family messages, mixed in with the chatter. */
  personal: string[];
  /**
   * News of the situation; the three phases split the scenario in thirds. Each report names who
   * reads it.
   */
  situation: { early: SituationReport[]; middle: SituationReport[]; late: SituationReport[] };
  /** Broadcast the evening before the hatch may open. */
  lockdownLifted: string;
  forecastRain: string[];
  forecastDry: string[];
  voices: RadioVoices;
}

/** Result of advancing the simulation. */
export interface AdvanceResult {
  state: SimulationState;
  hoursProcessed: number;
  /** Set when advancement stopped early (critical event, a journal page, or game over). */
  interruptedBy: 'critical-event' | 'journal' | 'game-over' | null;
}
