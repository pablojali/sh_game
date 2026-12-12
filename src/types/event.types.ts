import type { SpeakerId } from './story.types.ts';
import type { EquipmentId } from './shelter.types.ts';

export type EventSeverity = 'info' | 'warning' | 'critical';
export type EventCategory =
  | 'disaster'
  | 'equipment'
  | 'power'
  | 'water'
  | 'food'
  | 'air'
  | 'health'
  | 'structure'
  | 'milestone'
  | 'expedition'
  | 'radio'
  | 'decision';

/** How an event entered the log. */
export type EventOrigin = 'disaster' | 'random' | 'threshold' | 'consequence' | 'player';

/** Who speaks a radio message: the news anchor or the army general. */
export type RadioSpeaker = SpeakerId;

export interface EventLogEntry {
  /** Sequential id, unique within a game. */
  seq: number;
  tick: number;
  eventId: string;
  title: string;
  message: string;
  severity: EventSeverity;
  category: EventCategory;
  origin: EventOrigin;
  /** Radio messages only: whose voice it is. */
  speaker?: RadioSpeaker;
  /** Radio messages only: what kind of broadcast (older saves: read from the English title). */
  radio?: RadioKind;
  /** Trips only: what happened, for the journal (older saves: read from the English message). */
  trip?: TripFacts;
  /** Radio messages from a group of survivors found by scanning: the group's id. */
  radioGroup?: string;
  /** Radio messages: how well it came through (none: clearly, as before interference). */
  reception?: Reception;
}

/**
 * How a radio message came through: in full, only part of it (some information missing), in
 * fragments under heavy interference, picked up but impossible to understand, or not at all.
 */
export type Reception = 'clear' | 'partial' | 'garbled' | 'unintelligible' | 'lost';

/** The kinds of evening broadcast. */
export type RadioKind =
  | 'chatter'
  | 'personal'
  | 'weather'
  | 'report'
  | 'bulletin'
  | 'sweep'
  | 'sweepToday'
  | 'drop'
  | 'lockdown'
  /** A transmission the survivor sent (see RadioComms). */
  | 'outgoing'
  /** Someone answering one of the survivor's transmissions. */
  | 'answer'
  /** Picked up while scanning the frequencies. */
  | 'scan';

/** Signs of the rescue teams seen outside. */
export type RescueSign = 'tracks' | 'marker' | 'old';

/** The facts of a trip, in the log entries of its departure and its return. */
export interface TripFacts {
  /** Departure: gone to look for the rescue teams. */
  signal?: boolean;
  kcal?: number;
  waterL?: number;
  /** Names of the equipment found. */
  finds?: string[];
  /** Mishaps on the way (their index in the list of mishaps). */
  mishaps?: number[];
  signs?: RescueSign[];
  signalsLeft?: boolean;
}

/**
 * Normalised (0–1) state factors that raise an event's probability.
 * Each is computed by the EventEngine from the current state.
 */
export type EventFactor =
  | 'equipmentWear'
  | 'maintenanceOverdue'
  | 'structuralDamage'
  | 'humidity'
  | 'poorAirQuality'
  | 'weakCondition'
  | 'fatigue'
  | 'coldInterior'
  | 'warmInterior';

export interface EventModifier {
  factor: EventFactor;
  /** Chance multiplier is (1 + Σ weight × factor). */
  weight: number;
  /** Equipment the factor refers to (for equipment factors). */
  equipment?: EquipmentId;
}

export interface EventRequirements {
  /** Equipment that must be installed and not failed. */
  equipment?: EquipmentId;
  /** At least one of these must be installed and not failed. */
  anyEquipment?: EquipmentId[];
  noActiveIllness?: boolean;
}

export type EventEffect =
  | {
      type: 'equipmentFailure';
      equipment?: EquipmentId;
      pool?: EquipmentId[];
      conditionLoss: number;
    }
  | { type: 'equipmentDamage'; equipment: EquipmentId; amount: number }
  | {
      type: 'illness';
      name: string;
      severity: number;
      durationHours: number;
      /** Extra fluid need while ill, as a fraction of normal need × severity. */
      fluidLossFactor?: number;
    }
  | { type: 'structuralDamage'; amount: number; seepage: number }
  | { type: 'foodSpoilage'; fraction: number }
  | { type: 'injury'; amount: number };

export interface EventDefinition {
  id: string;
  title: string;
  message: string;
  category: EventCategory;
  severity: EventSeverity;
  /** Probability per day before modifiers. */
  baseChancePerDay: number;
  /** Upper bound on the modified daily probability. */
  maxChancePerDay: number;
  /** Earliest survival day on which the event can happen. */
  minDay: number;
  /** Days before the same event can happen again. */
  cooldownDays: number;
  requires?: EventRequirements;
  modifiers: EventModifier[];
  effect: EventEffect;
}
