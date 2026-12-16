import type { ActivityLevel, HumanState, SleepPriority } from './human.types.ts';
import type { EquipmentDefinition, EquipmentId, ShelterState } from './shelter.types.ts';
import type { ResourceState } from './resource.types.ts';
import type { EventDefinition, EventLogEntry, RescueSign } from './event.types.ts';
import type {
  ExpeditionObjective,
  ExpeditionOutcome,
  ScenarioDefinition,
  SectorId,
  SimulationConfig,
  StressKind,
} from './config.types.ts';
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
  /**
   * The player sent the survivor outside at this tick: the chosen plan (`true` in older saves:
   * the default plan).
   */
  goOutside?: boolean | TripPlan;
  /** Medical units the player used by hand at this tick. */
  useMedical?: number;
  /** The player watched the optional video during a trip: a relief crate on the way back. */
  tripBonus?: boolean;
  /** The player cranked the lantern at this tick. */
  crankLantern?: boolean;
  /** Radio messages the player sent at this tick, in order. */
  transmit?: TransmitRecord[];
}

/** A message sent on the radio, as the decision history keeps it (see engine/RadioComms.ts). */
export interface TransmitRecord {
  action: CommAction | 'reply';
  reply?: CommReply;
  replyTo?: number;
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
  /** What the survivor has sent and what came of it. Absent in saves from before transmitting. */
  comms?: CommsState;
}

/** Transmissions the survivor can start (see engine/RadioComms.ts). */
export type CommAction = 'sos' | 'location' | 'survivors' | 'scan';

/** Predefined answers to an incoming transmission. */
export type CommReply = 'alive' | 'safe' | 'medical' | 'survivors' | 'moving';

/**
 * What came of a transmission: nobody picked it up (`lost`), someone did but could not make it
 * out (`garbled`) or understood only part of it (`partial`), understood it but said nothing
 * (`detected`), an answer is on its way (`awaiting`) or arrived (`answered`). Scans: `found`
 * something on the air, something too garbled to make out (`garbled`), or `nothing`.
 */
export type CommResult =
  'lost' | 'garbled' | 'partial' | 'detected' | 'awaiting' | 'answered' | 'found' | 'nothing';

/**
 * How much of a call the other side understood: all of it, only part (`partial`: no useful
 * information got through) or nothing (`none`: picked up, but lost in the static).
 */
export type CommUnderstood = 'full' | 'partial' | 'none';

/** Who an answer comes from and what it is about (its words are picked when it arrives). */
export type CommTopic =
  | 'sos'
  | 'sosLockdown'
  | 'location'
  | 'survivors'
  | 'survivorsDrop'
  | 'alive'
  | 'safe'
  | 'medical'
  | 'moving'
  | 'groupAlive'
  | 'groupSafe'
  | 'groupMedical'
  | 'groupSurvivors'
  | 'groupMoving'
  | 'sosPartial'
  | 'locationPartial'
  | 'sayAgain';

export interface CommRecord {
  /** Stable id: the tick and what was sent. */
  id: string;
  tick: number;
  action: CommAction | 'reply';
  reply?: CommReply;
  /** Sequence number of the incoming message answered. */
  replyTo?: number;
  /** Replies to a group of survivors: which group. */
  group?: string;
  result: CommResult;
  /** How much the other side understood (older saves: all of it). */
  understood?: CommUnderstood;
  /** Sequence number of the log entry with the answer, once it came. */
  answerSeq?: number;
}

/** An answer on its way: it comes on the air at `dueTick` (if the survivor is home to hear it). */
export interface PendingAnswer {
  recordId: string;
  dueTick: number;
  topic: CommTopic;
  /** Answers from a group of survivors: which group. */
  group?: string;
  /** Times it was sent again because nothing got through (lost in the static). */
  retries?: number;
}

export interface CommsState {
  /** The latest transmissions, oldest first (the last 40). */
  records: CommRecord[];
  pending: PendingAnswer[];
  /** Distress calls the rescue command picked up (capped): rescue teams look for this place. */
  sosHeard: number;
  /** The rescue command confirmed the shelter's position. */
  located: boolean;
  /** Groups of survivors found by scanning, and those the survivor talked to. */
  groups: string[];
  contacted: string[];
  /** Groups that promised to leave a medical kit at the hatch (each only once). */
  gifts: string[];
  /** Incoming messages already answered (their sequence numbers). */
  repliedTo: number[];
}

/** What the player chose before a trip: how long, and what for. */
export interface TripPlan {
  hours: number;
  objective: ExpeditionObjective;
  /** The sector picked on the map (absent: no particular place, as forced trips and old saves). */
  sector?: SectorId;
  /**
   * The building or plot picked in the sector's close-up (an id of the map's own, e.g.
   * `commercial-market`). It changes nothing in the trip: it is remembered as searched.
   */
  spot?: string;
}

/** Water and food carried in the pack (the trip's supplies). */
export interface TripPack {
  waterL: number;
  foodKcal: number;
}

/** What happened on the last trip, for the summary when the survivor comes back. */
export interface TripReport {
  objective: ExpeditionObjective;
  sector?: SectorId;
  reason: ExpeditionState['reason'];
  outcome: ExpeditionOutcome;
  departedTick: number;
  hours: number;
  /** What was brought back, one line each (food, water, equipment). */
  found: { label: string; kg: number }[];
  /** Supplies eaten and drunk on the way (all of them). */
  consumed: TripPack;
  /** What the pack carried back, and the most it can hold. */
  packKg: number;
  capacityKg: number;
  incidents: string[];
  discoveries: string[];
  /** Signals left outside so far (signal trips). */
  signals: number;
  health: number;
  energy: number;
  fatigue: number;
}

/** A trip outside the shelter: forced (food or water ran out) or chosen by the player. */
export interface ExpeditionState {
  /** What ran out, or `voluntary` when the player chose to go out. */
  reason: 'food' | 'water' | 'both' | 'voluntary';
  departedTick: number;
  returnTick: number;
  /** A relief crate waits on the way back (the reward of the optional video). */
  bonus?: boolean;
  /** Back after the safe hour: more likely to get hurt or killed. */
  late?: boolean;
  /** Left before the lockdown ended: a severe injury or death is certain. */
  sealed?: boolean;
  /** What the trip is for (absent in older saves: supplies). */
  objective?: ExpeditionObjective;
  /** Where it heads for (absent: no particular sector). */
  sector?: SectorId;
  /** Supplies still in the pack (absent in older saves: none). */
  pack?: TripPack;
  /** Supplies eaten and drunk so far. */
  used?: TripPack;
  /** Mishaps and discoveries so far, for the summary. */
  incidents?: string[];
  discoveries?: string[];
  /** The same mishaps by kind, and the signs of rescue seen (for the journal). */
  incidentKinds?: number[];
  signs?: RescueSign[];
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
  /**
   * Trips made so far and the earliest tick for the next one; signals left outside and the
   * summary of the last trip (both absent in older saves).
   */
  trips: {
    count: number;
    nextAllowedTick: number;
    signals?: number;
    last?: TripReport;
    /** When each sector was last searched (departure ticks, the latest few). Older saves: none. */
    visits?: Partial<Record<SectorId, number[]>>;
    /** The buildings and plots already searched in each sector (the map marks them). */
    searched?: Partial<Record<SectorId, string[]>>;
  };
  disaster: {
    aftershocks: number;
    lastAftershockTick: number | null;
  };
  /** The personal journal: a page every third day. Absent in saves from before it existed. */
  journal?: JournalState;
  /** The survivor chosen at the start. Absent in saves from before the choice: a man. */
  character?: CharacterState;
  /**
   * Hidden bookkeeping of the psychological share of Fatigue (see StressEngine). Not shown to
   * the player, who only sees Fatigue. Absent in older saves: none yet.
   */
  stress?: StressState;
}

export interface StressState {
  /** Fatigue points that come from stress rather than the body (0 to the configured max). */
  strain: number;
  /** Consecutive waking hours at home without light. */
  darkHours: number;
  /** Tick of the last radio broadcast heard (or of the start). */
  lastNewsTick: number;
  /** Tick of the last moment that weighed on the mind. */
  lastBadTick: number | null;
  /** Each kind of moment: how many times lately and when last (repeats count less). */
  recent: Partial<Record<StressKind, { n: number; tick: number }>>;
}

/** All static content the engine runs on. Swap it to change scenario or tuning. */
export interface SimulationContent {
  scenario: ScenarioDefinition;
  catalog: EquipmentDefinition[];
  events: EventDefinition[];
  config: SimulationConfig;
  radio: RadioScript;
  /**
   * The scenario's own words in the event log and the journal (`log`, `narrative`: the quake, its
   * shocks, the ending), next to the shared ones in src/data/i18n.
   */
  story?: Record<string, Record<string, string>>;
  /**
   * What shows at each moment (the Studio's Visuals): a scene photo or a video by name, or empty
   * for the drawn scene. `opening` is the video played before the scenario's intro. (`photo` is
   * the older name of `media`.)
   */
  scenery?: { scene: string; media?: string; photo?: string }[];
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
  /** Answers to the survivor's transmissions (absent: generic answers). */
  comms?: CommsScript;
}

/** A group of survivors that can be found by scanning the frequencies. */
export interface RadioGroup {
  id: string;
  /** How they call themselves on the air ("the school group"). */
  name: string;
  /** What is heard when they are found. */
  text: string;
}

/**
 * The scenario's answers to the survivor's calls, by topic. `{place}`, `{from}`, `{to}` and
 * `{group}` are filled in by the engine.
 */
export interface CommsScript {
  answers: Partial<Record<CommTopic, string[]>>;
  groups: RadioGroup[];
  /** An automatic relay heard while scanning that repeats the next sweep's dates. */
  relaySweep: string[];
  /** Nothing new on the relay. */
  relayRepeat: string[];
}

/** Result of advancing the simulation. */
export interface AdvanceResult {
  state: SimulationState;
  hoursProcessed: number;
  /** Set when advancement stopped early (critical event, a journal page, or game over). */
  interruptedBy: 'critical-event' | 'journal' | 'game-over' | null;
}
