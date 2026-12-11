import { midSentence, say } from './text.ts';
import type { ActivityLevel, HumanState } from '../types/human.types.ts';
import type { SimulationConfig } from '../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import { clamp, clamp01, clampPercent } from './math.ts';
import { consumeMedicalUnit } from './ResourceEngine.ts';

/**
 * Human physiology, one hour at a time.
 *
 * Transparent, simplified model — not a medical simulation:
 * - Food: calorie debt drives hunger; body reserves cover sustained deficits and metabolism
 *   slows as reserves run out. Starvation harms health only once reserves are nearly gone.
 * - Water: a water deficit drives hydration; the body conserves water as it dehydrates.
 * - Sleep: fatigue builds while awake and recovers during sleep, scaled by sleep quality. The
 *   share of fatigue that comes from stress (StressEngine) does not recover in sleep.
 * - Temperature: body temperature drifts when the shelter is too cold or hot, or with fever.
 * - Health: each harmful condition contributes a capped hourly loss, so decline is progressive.
 */

export interface HourContext {
  asleep: boolean;
  /** Spending this hour on maintenance work. */
  working: boolean;
  /** Activity the occupant can actually sustain this hour. */
  activity: ActivityLevel;
  kcalEaten: number;
  waterDrunkL: number;
  shelterTemperatureC: number;
  airQuality: number;
  tick: number;
  /**
   * Fatigue points from stress (StressEngine): sleep rests the body down to this, not below,
   * and restores a little less energy while it is high. Absent: none.
   */
  strain?: number;
}

export function createInitialHuman(config: SimulationConfig): HumanState {
  const i = config.human.initial;
  const human: HumanState = {
    hunger: 0,
    hydration: 100,
    energy: i.energy,
    fatigue: i.fatigue,
    bodyTemperature: i.bodyTemperature,
    health: i.health,
    physicalCondition: i.physicalCondition,
    calorieDebtKcal: i.calorieDebtKcal,
    bodyReserveKcal: i.bodyReserveKcal,
    waterDeficitL: i.waterDeficitL,
    asleep: false,
    injury: 0,
    injuryTreated: false,
    illness: null,
    lastMedicalCareTick: null,
    alive: true,
    causeOfDeath: null,
  };
  human.hunger = hungerFromDebt(human.calorieDebtKcal, config);
  human.hydration = hydrationFromDeficit(human.waterDeficitL, config);
  return human;
}

/**
 * A new wound: adds `amount` injury (healing over time) and takes health at once.
 * Returns the health lost, rounded, for messages.
 */
export function injure(human: HumanState, amount: number, config: SimulationConfig): number {
  const before = human.health;
  human.injury = Math.min(100, human.injury + amount);
  human.injuryTreated = false;
  human.health = clampPercent(human.health - amount * config.human.injury.healthLossPerPoint);
  return Math.round(before - human.health);
}

export function hungerFromDebt(debtKcal: number, config: SimulationConfig): number {
  return clampPercent((debtKcal / config.human.nutrition.hungerScaleKcal) * 100);
}

export function hydrationFromDeficit(deficitL: number, config: SimulationConfig): number {
  return clampPercent(100 * (1 - deficitL / config.human.hydration.criticalDeficitL));
}

/** The activity the occupant can sustain given their energy. */
export function effectiveActivity(
  human: HumanState,
  requested: ActivityLevel,
  config: SimulationConfig,
): ActivityLevel {
  if (human.energy < 10) return 'rest';
  if (requested === 'intense' && human.energy < config.human.energy.minForIntenseActivity)
    return 'moderate';
  return requested;
}

export function canWork(human: HumanState, config: SimulationConfig): boolean {
  return human.alive && !human.asleep && human.energy >= config.human.energy.minForMaintenance;
}

/** Sleep quality 0.3–1 from room temperature, air, illness and hunger. */
export function sleepQuality(
  human: HumanState,
  temperatureC: number,
  airQuality: number,
  config: SimulationConfig,
): number {
  const c = config.human.comfort;
  const q =
    1 -
    0.06 * Math.max(0, c.sleepLowC - temperatureC) -
    0.06 * Math.max(0, temperatureC - c.sleepHighC) -
    (airQuality < 50 ? (50 - airQuality) / 100 : 0) -
    (human.illness ? human.illness.severity * 0.3 : 0) -
    Math.max(0, human.hunger - 70) / 100;
  return clamp(q, 0.3, 1);
}

/** Advances the occupant by one hour. Mutates `human`. */
export function stepHuman(human: HumanState, ctx: HourContext, content: SimulationContent): void {
  if (!human.alive) return;
  const cfg = content.config.human;
  const n = cfg.nutrition;
  const T = ctx.shelterTemperatureC;
  human.asleep = ctx.asleep;

  // --- Food ---------------------------------------------------------------------------------
  const reserveFraction = clamp01(human.bodyReserveKcal / cfg.initial.bodyReserveKcal);
  const metabolic = n.minMetabolicFactor + (1 - n.minMetabolicFactor) * reserveFraction;
  const activityFactor = ctx.asleep
    ? n.sleepFactor
    : ctx.working
      ? Math.max(n.maintenanceFactor, n.activityFactor[ctx.activity])
      : n.activityFactor[ctx.activity];
  const coldStress = Math.max(0, cfg.comfort.comfortLowC - T) * n.coldBurnPerDegree;
  const illnessBurn = human.illness ? 1 + 0.1 * human.illness.severity : 1;
  const burn =
    (n.basalKcalPerDay / 24) * activityFactor * metabolic * (1 + coldStress) * illnessBurn;

  human.calorieDebtKcal += burn - ctx.kcalEaten;
  if (human.calorieDebtKcal < 0) {
    human.bodyReserveKcal = Math.min(
      cfg.initial.bodyReserveKcal * 1.2,
      human.bodyReserveKcal - human.calorieDebtKcal * n.surplusStorageEfficiency,
    );
    human.calorieDebtKcal = 0;
  }
  if (human.calorieDebtKcal > n.reserveMobilizationThresholdKcal && human.bodyReserveKcal > 0) {
    const mobilized = Math.min(
      n.reserveMobilizationKcalPerHour,
      human.bodyReserveKcal,
      human.calorieDebtKcal - n.reserveMobilizationThresholdKcal,
    );
    human.calorieDebtKcal -= mobilized;
    human.bodyReserveKcal -= mobilized;
  }
  human.calorieDebtKcal = Math.min(human.calorieDebtKcal, n.maxCalorieDebtKcal);
  human.hunger = hungerFromDebt(human.calorieDebtKcal, content.config);

  // --- Water --------------------------------------------------------------------------------
  const h = cfg.hydration;
  const waterActivity = ctx.asleep
    ? h.activityFactor.rest * 0.8
    : h.activityFactor[ctx.working ? 'moderate' : ctx.activity];
  const heat = 1 + Math.max(0, T - h.heatThresholdC) * h.heatFactorPerDegree;
  const conservation =
    h.minConservationFactor + (1 - h.minConservationFactor) * (human.hydration / 100);
  const illnessFluid = human.illness
    ? 1 + human.illness.fluidLossFactor * human.illness.severity
    : 1;
  const need = (h.baseNeedLPerDay / 24) * waterActivity * heat * conservation * illnessFluid;
  human.waterDeficitL = clamp(
    human.waterDeficitL + need - ctx.waterDrunkL,
    0,
    h.criticalDeficitL * 1.5,
  );
  human.hydration = hydrationFromDeficit(human.waterDeficitL, content.config);

  // --- Body temperature ----------------------------------------------------------------------
  const c = cfg.comfort;
  let target = 37;
  if (T < c.hypothermiaBelowC) target -= (c.hypothermiaBelowC - T) * c.coldBodyDropPerDegree;
  if (T > c.hyperthermiaAboveC) target += (T - c.hyperthermiaAboveC) * c.heatBodyRisePerDegree;
  if (human.illness) target += human.illness.severity * c.feverPerSeverity;
  human.bodyTemperature += (target - human.bodyTemperature) * c.bodyTempResponsePerHour;

  // --- Energy and fatigue --------------------------------------------------------------------
  const quality = sleepQuality(human, T, ctx.airQuality, content.config);
  const energyCap = clampPercent(
    100 -
      Math.max(0, human.hunger - 50) * 0.8 -
      Math.max(0, 60 - human.hydration) * 0.8 -
      (100 - human.health) * 0.3 -
      (human.illness ? human.illness.severity * 20 : 0),
  );
  if (ctx.asleep) {
    const strain = ctx.strain ?? 0;
    const restless = 1 - ((cfg.fatigue.stress?.sleepEnergyPenalty ?? 0) * strain) / 100;
    human.energy += cfg.energy.sleepRecoveryPerHour * quality * restless;
    // Sleep rests the body; what stress adds to Fatigue stays (it fades by other means).
    const floor = Math.min(human.fatigue, strain);
    human.fatigue = Math.max(floor, human.fatigue - cfg.fatigue.sleepRecoveryPerHour * quality);
  } else {
    const act = ctx.working ? 'moderate' : ctx.activity;
    human.energy -= cfg.energy.awakeDrainPerHour[act];
    human.fatigue +=
      cfg.fatigue.awakeGainPerHour[act] +
      (ctx.airQuality < 50 ? cfg.fatigue.poorAirExtraPerHour : 0);
  }
  human.energy = clamp(human.energy, 0, energyCap);
  human.fatigue = clampPercent(human.fatigue);

  // --- Illness and injury --------------------------------------------------------------------
  if (human.illness) {
    human.illness.remainingHours -= 1;
  }
  if (human.injury > 0) {
    const mult = human.injuryTreated ? cfg.injury.treatedHealMultiplier : 1;
    human.injury = Math.max(0, human.injury - cfg.injury.healPerHour * mult);
    if (human.injury === 0) human.injuryTreated = false;
  }

  // --- Health --------------------------------------------------------------------------------
  const hc = cfg.health;
  const fever = human.illness ? human.illness.severity * c.feverPerSeverity : 0;
  const losses: Record<string, number> = {
    dehydration:
      human.hydration < hc.dehydrationThreshold
        ? hc.dehydrationMaxLossPerHour *
          ((hc.dehydrationThreshold - human.hydration) / hc.dehydrationThreshold) ** 2
        : 0,
    starvation:
      human.bodyReserveKcal <= cfg.initial.bodyReserveKcal * hc.starvationReserveFraction &&
      human.hunger > 80
        ? hc.starvationLossPerHour
        : 0,
    hypothermia:
      human.bodyTemperature < 37 - hc.bodyTempToleranceC
        ? (37 - hc.bodyTempToleranceC - human.bodyTemperature) * hc.bodyTempLossPerDegreePerHour
        : 0,
    // Fever is accounted for under illness, so it does not count as overheating.
    hyperthermia:
      human.bodyTemperature > 37 + hc.bodyTempToleranceC + fever
        ? (human.bodyTemperature - 37 - hc.bodyTempToleranceC - fever) *
          hc.bodyTempLossPerDegreePerHour
        : 0,
    poorAir:
      ctx.airQuality < hc.poorAirThreshold
        ? hc.poorAirMaxLossPerHour * ((hc.poorAirThreshold - ctx.airQuality) / hc.poorAirThreshold)
        : 0,
    illness: human.illness
      ? hc.illnessLossPerHour *
        human.illness.severity *
        (human.illness.treated ? hc.treatedIllnessFactor : 1)
      : 0,
    injuries: human.injury * hc.injuryLossPerPointPerHour,
    exhaustion: human.fatigue >= hc.exhaustionThreshold ? hc.exhaustionLossPerHour : 0,
  };
  let totalLoss = 0;
  let mainCause = '';
  let mainLoss = 0;
  for (const [cause, loss] of Object.entries(losses)) {
    totalLoss += loss;
    if (loss > mainLoss) {
      mainLoss = loss;
      mainCause = cause;
    }
  }
  totalLoss = Math.min(totalLoss, hc.maxLossPerHour);

  const wellCared = human.hydration > 50 && human.hunger < 80 && !human.illness && human.injury < 5;
  const regen =
    totalLoss < 0.01 && wellCared
      ? hc.regenPerHour *
        (0.5 + human.physicalCondition / 200) *
        (ctx.asleep ? hc.sleepRegenMultiplier : 1)
      : 0;
  human.health = clampPercent(human.health - totalLoss + regen);

  // --- Physical condition (slow) -------------------------------------------------------------
  const pc = cfg.physicalCondition;
  let pcDelta = pc.activityPerDay[ctx.activity];
  if (pcDelta > 0 && human.hunger > pc.trainingHungerLimit) pcDelta = 0;
  if (reserveFraction < pc.malnutritionReserveFraction) {
    pcDelta -=
      pc.malnutritionMaxLossPerDay * (1 - reserveFraction / pc.malnutritionReserveFraction);
  }
  if (human.illness) pcDelta -= pc.illnessLossPerDay;
  if (human.hydration < pc.dehydrationThreshold) pcDelta -= pc.dehydrationLossPerDay;
  human.physicalCondition = clampPercent(human.physicalCondition + pcDelta / 24);

  if (human.health <= 0) {
    human.alive = false;
    human.causeOfDeath = say(CAUSES[mainCause] ?? 'log.causeDeterioration');
  }
}

/**
 * Automatic medical care: treats new illnesses and significant injuries, and gives supportive
 * care when health is low. Each treatment uses one medical unit. Mutates the draft.
 */
export function applyMedicalCare(draft: SimulationState, content: SimulationContent): LogDraft[] {
  const human = draft.human;
  const med = content.config.human.medical;
  const logs: LogDraft[] = [];
  if (!human.alive) return logs;

  if (human.illness && !human.illness.treated && consumeMedicalUnit(draft.resources)) {
    human.illness.treated = true;
    human.illness.remainingHours = Math.ceil(
      human.illness.remainingHours * med.treatedIllnessDurationFactor,
    );
    logs.push(
      medLog(
        'treat-illness',
        say('log.treatedTitle', { name: human.illness.name }),
        say('log.treated'),
      ),
    );
  }

  if (
    human.injury > content.config.human.injury.treatAbove &&
    !human.injuryTreated &&
    consumeMedicalUnit(draft.resources)
  ) {
    human.injuryTreated = true;
    logs.push(medLog('treat-injury', say('log.injuryTreatedTitle'), say('log.injuryTreated')));
  }

  const due =
    human.lastMedicalCareTick === null ||
    draft.tick - human.lastMedicalCareTick >= med.careIntervalHours;
  if (human.health < med.careBelowHealth && due && consumeMedicalUnit(draft.resources)) {
    human.health = clampPercent(human.health + med.careHealthGain);
    human.lastMedicalCareTick = draft.tick;
    logs.push(medLog('supportive-care', say('log.supportiveCareTitle'), say('log.supportiveCare')));
  }
  return logs;
}

/** Why a medical unit cannot be used by hand right now, or null if it can. */
export function medicalBlocker(state: SimulationState, content: SimulationContent): string | null {
  const human = state.human;
  if (state.status !== 'running' || !human.alive) return say('log.gameOver');
  if (state.expedition) return say('log.youAreOutside');
  if (state.resources.medicalUnits < 1) return say('log.noMedicalUnits');
  const untreatedIllness = human.illness !== null && !human.illness.treated;
  const untreatedInjury = human.injury >= 1 && !human.injuryTreated;
  if (!untreatedIllness && !untreatedInjury && human.health >= 99) return say('log.nothingToTreat');
  void content;
  return null;
}

/**
 * The player uses one medical unit: it treats an untreated illness and dresses untreated
 * wounds, and restores a little health. Mutates the draft; check `medicalBlocker` first.
 */
export function applyManualCare(draft: SimulationState, content: SimulationContent): LogDraft {
  const human = draft.human;
  const med = content.config.human.medical;
  consumeMedicalUnit(draft.resources);
  const done: string[] = [];
  if (human.illness && !human.illness.treated) {
    human.illness.treated = true;
    human.illness.remainingHours = Math.ceil(
      human.illness.remainingHours * med.treatedIllnessDurationFactor,
    );
    done.push(say('log.illnessTreated', { name: midSentence(human.illness.name) }));
  }
  if (human.injury >= 1 && !human.injuryTreated) {
    human.injuryTreated = true;
    done.push(say('log.woundsDressed'));
  }
  const before = human.health;
  human.health = clampPercent(human.health + med.manualHealthGain);
  const gained = Math.round(human.health - before);
  if (gained > 0) done.push(say('log.healthGained', { amount: gained }));
  return {
    eventId: 'manual-care',
    title: say('log.manualCareTitle'),
    message: say('log.manualCare', {
      list: done.join(say('log.listSeparator')) || say('log.noChange'),
    }),
    severity: 'info',
    category: 'health',
    origin: 'player',
  };
}

/** Ends illnesses whose course has run. */
export function resolveIllness(human: HumanState): LogDraft[] {
  if (!human.illness || human.illness.remainingHours > 0) return [];
  const name = human.illness.name;
  human.illness = null;
  return [
    {
      eventId: 'illness-recovered',
      title: say('log.recoveredTitle', { name }),
      message: say('log.recovered'),
      severity: 'info',
      category: 'health',
      origin: 'consequence',
    },
  ];
}

/** Keys of the causes of death, by the health losses' names. */
const CAUSES: Record<string, string> = {
  dehydration: 'log.causeDehydration',
  starvation: 'log.causeStarvation',
  hypothermia: 'log.causeHypothermia',
  hyperthermia: 'log.causeHyperthermia',
  poorAir: 'log.causePoorAir',
  illness: 'log.causeIllness',
  injuries: 'log.causeInjuries',
  exhaustion: 'log.causeExhaustion',
};

function medLog(eventId: string, title: string, message: string): LogDraft {
  return { eventId, title, message, severity: 'info', category: 'health', origin: 'consequence' };
}
