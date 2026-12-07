/** Physical state of the shelter occupant. All 0–100 scales unless stated otherwise. */

export type ActivityLevel = 'rest' | 'light' | 'moderate' | 'intense';
export type SleepPriority = 'low' | 'normal' | 'high';

export interface IllnessState {
  /** Event definition that caused it. */
  sourceEventId: string;
  name: string;
  /** 0–1. Scales health drain and fever. */
  severity: number;
  remainingHours: number;
  treated: boolean;
  /** Extra fluid need while ill (fraction of normal need × severity). */
  fluidLossFactor: number;
}

export interface HumanState {
  /** 0 = satiated, 100 = starving (derived from calorie debt). */
  hunger: number;
  /** 100 = fully hydrated, 0 = critically dehydrated (derived from water deficit). */
  hydration: number;
  /** Short-term stamina. 100 = rested and alert. */
  energy: number;
  /** Accumulated sleep debt. 0 = none, 100 = exhausted. */
  fatigue: number;
  /** Core body temperature in °C. */
  bodyTemperature: number;
  /** Overall health. Reaching 0 ends the game. */
  health: number;
  /** Long-term fitness and strength. Changes slowly. */
  physicalCondition: number;

  /** Hidden: kcal the body still needs (short-term). Drives hunger. */
  calorieDebtKcal: number;
  /** Hidden: kcal of body energy reserves (fat/muscle) available to cover deficits. */
  bodyReserveKcal: number;
  /** Hidden: litres of water the body is short. Drives hydration. */
  waterDeficitL: number;
  /** Hidden: recent exposure to untreated water (litres, decays). */
  untreatedWaterExposureL: number;

  asleep: boolean;
  /** 0–100 injury severity; heals slowly. */
  injury: number;
  /** Whether the current injury has received a medical unit. */
  injuryTreated: boolean;
  illness: IllnessState | null;
  /** Tick of the last automatic medical treatment for low health. */
  lastMedicalCareTick: number | null;
  alive: boolean;
  causeOfDeath: string | null;
}
