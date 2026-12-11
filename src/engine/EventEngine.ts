import { say } from './text.ts';
import type {
  EventDefinition,
  EventEffect,
  EventFactor,
  EventModifier,
} from '../types/event.types.ts';
import { injure } from './HumanEngine.ts';
import type { EquipmentId } from '../types/shelter.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import type { RandomGenerator } from './RandomGenerator.ts';
import type { TimeInfo } from './TimeEngine.ts';
import { clamp01 } from './math.ts';
import { equipmentDefinition, isOperational } from './equipment.ts';
import { getCapacities, withdraw } from './ResourceEngine.ts';

/**
 * Hybrid event system:
 *  1. Deterministic consequences — produced by the other engines (breakdowns, repairs…) and by
 *     threshold notices here (power outage, low water…).
 *  2. Probability-based events — defined in data/events/*.json.
 *  3. State-conditioned probability — each event's daily chance is scaled by normalised state
 *     factors: chance = min(max, base × (1 + Σ weight × factor)).
 *
 * Fairness rules: per-event cooldowns, a minimum day, a daily cap on random events, and
 * requirements (no failure event for equipment that is not installed or already broken).
 */

// ---------------------------------------------------------------------------------------------
// Probability
// ---------------------------------------------------------------------------------------------

export function factorValue(
  factor: EventFactor,
  state: SimulationState,
  content: SimulationContent,
  equipment?: EquipmentId,
): number {
  const sh = state.shelter;
  const h = state.human;
  switch (factor) {
    case 'equipmentWear':
      return equipment ? clamp01(1 - sh.equipment[equipment].condition / 100) : 0;
    case 'maintenanceOverdue':
      return equipment
        ? clamp01(
            sh.equipment[equipment].hoursSinceMaintenance /
              content.config.shelter.equipment.maintenanceOverdueHours,
          )
        : 0;
    case 'structuralDamage':
      return clamp01(1 - sh.structural / 100);
    case 'humidity':
      return clamp01((sh.humidity - 60) / 40);
    case 'poorAirQuality':
      return clamp01((70 - sh.airQuality) / 70);
    case 'weakCondition':
      return clamp01(1 - (h.physicalCondition + h.health) / 200);
    case 'fatigue':
      return clamp01((h.fatigue - 40) / 60);
    case 'coldInterior':
      return clamp01((16 - sh.temperatureC) / 10);
    case 'warmInterior':
      return clamp01((sh.temperatureC - 22) / 10);
  }
}

export function dailyChance(
  def: EventDefinition,
  state: SimulationState,
  content: SimulationContent,
): number {
  const boost = def.modifiers.reduce(
    (sum: number, m: EventModifier) =>
      sum + m.weight * factorValue(m.factor, state, content, m.equipment),
    0,
  );
  return Math.min(def.maxChancePerDay, def.baseChancePerDay * (1 + boost));
}

/** Converts a daily probability into an equivalent hourly one. */
export function hourlyChance(perDay: number): number {
  return 1 - (1 - perDay) ** (1 / 24);
}

export function requirementsMet(def: EventDefinition, state: SimulationState): boolean {
  const r = def.requires;
  if (!r) return true;
  const eq = state.shelter.equipment;
  if (r.equipment && !isOperational(eq[r.equipment])) return false;
  if (r.anyEquipment && !r.anyEquipment.some((id) => isOperational(eq[id]))) return false;
  if (r.noActiveIllness && state.human.illness) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Random events
// ---------------------------------------------------------------------------------------------

/** Rolls every eligible event for one hour. Mutates the draft. */
export function rollEvents(
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
  time: TimeInfo,
): LogDraft[] {
  const logs: LogDraft[] = [];
  const max = content.config.events.maxRandomEventsPerDay;
  if (draft.randomEventsToday[0] !== time.dayIndex) draft.randomEventsToday = [time.dayIndex, 0];

  for (const def of content.events) {
    if (draft.randomEventsToday[1] >= max) break;
    if (time.dayNumber < def.minDay) continue;
    if ((draft.eventCooldowns[def.id] ?? 0) > time.tick) continue;
    if (!requirementsMet(def, draft)) continue;

    if (!rng.chance(hourlyChance(dailyChance(def, draft, content)))) continue;

    const detail = applyEffect(def.id, def.effect, draft, content, rng);
    if (detail === null) continue;
    draft.eventCooldowns[def.id] = time.tick + def.cooldownDays * 24;
    draft.randomEventsToday = [time.dayIndex, draft.randomEventsToday[1] + 1];
    logs.push({
      eventId: def.id,
      title: def.title,
      message: detail ? `${def.message} ${detail}` : def.message,
      severity: def.severity,
      category: def.category,
      origin: 'random',
    });
  }
  return logs;
}

/** Applies an event effect. Returns extra detail for the log, or null if it could not apply. */
export function applyEffect(
  sourceEventId: string,
  effect: EventEffect,
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
): string | null {
  const sh = draft.shelter;
  switch (effect.type) {
    case 'equipmentFailure': {
      const candidates = (effect.pool ?? (effect.equipment ? [effect.equipment] : [])).filter(
        (id) => isOperational(sh.equipment[id]),
      );
      if (candidates.length === 0) return null;
      const id = candidates.length === 1 ? (candidates[0] as EquipmentId) : rng.pick(candidates);
      const eq = sh.equipment[id];
      eq.failed = true;
      eq.condition = Math.max(0, eq.condition - effect.conditionLoss);
      return effect.pool
        ? say('log.affected', { name: equipmentDefinition(id, content).name })
        : '';
    }
    case 'equipmentDamage': {
      const eq = sh.equipment[effect.equipment];
      if (!eq.installed) return null;
      eq.condition = Math.max(0, eq.condition - effect.amount);
      return '';
    }
    case 'illness':
      if (draft.human.illness) return null;
      draft.human.illness = {
        sourceEventId,
        name: effect.name,
        severity: effect.severity,
        fluidLossFactor: effect.fluidLossFactor ?? 0,
        remainingHours: effect.durationHours,
        treated: false,
      };
      return '';
    case 'structuralDamage':
      sh.structural = Math.max(0, sh.structural - effect.amount);
      sh.seepage += effect.seepage;
      return '';
    case 'foodSpoilage': {
      const lost = withdraw(
        draft.resources,
        'foodKcal',
        draft.resources.foodKcal * effect.fraction,
      );
      return say('log.foodLostDetail', { amount: Math.round(lost / 1000) });
    }
    case 'injury':
      return say('log.healthLost', { amount: injure(draft.human, effect.amount, content.config) });
  }
}

// ---------------------------------------------------------------------------------------------
// Threshold notices (deterministic)
// ---------------------------------------------------------------------------------------------

interface NoticeRule {
  key: string;
  /** Condition that triggers the notice. */
  active: (s: SimulationState, c: SimulationContent) => boolean;
  /** Condition under which the notice is re-armed (defaults to !active). */
  reset?: (s: SimulationState, c: SimulationContent) => boolean;
  entry: Omit<LogDraft, 'origin'>;
}

const daysOf = (amount: number, perDay: number) => (perDay > 0 ? amount / perDay : Infinity);

const NOTICES: NoticeRule[] = [
  {
    key: 'power-outage',
    active: (s) => s.shelter.power.status === 'outage',
    reset: (s, c) =>
      s.resources.batteryWh >
      getCapacities(s.shelter.equipment, c, s.shelter.salvage).batteryWh * 0.1,
    entry: {
      eventId: 'power-outage',
      title: 'log.powerOutageTitle',
      message: 'log.powerOutage',
      severity: 'critical',
      category: 'power',
    },
  },
  {
    key: 'water-low',
    active: (s, c) =>
      daysOf(s.resources.potableWaterL, s.decisions.waterRationL) <
      c.config.thresholds.lowWaterDays,
    entry: {
      eventId: 'water-low',
      title: 'log.waterLowTitle',
      message: 'log.waterLow',
      severity: 'warning',
      category: 'water',
    },
  },
  {
    key: 'water-out',
    active: (s) => s.resources.potableWaterL < 0.5,
    entry: {
      eventId: 'water-out',
      title: 'log.waterOutTitle',
      message: 'log.waterOut',
      severity: 'critical',
      category: 'water',
    },
  },
  {
    key: 'food-low',
    active: (s, c) =>
      daysOf(
        s.resources.foodKcal,
        s.decisions.foodRation * c.config.human.nutrition.fullRationKcalPerDay,
      ) < c.config.thresholds.lowFoodDays,
    entry: {
      eventId: 'food-low',
      title: 'log.foodLowTitle',
      message: 'log.foodLow',
      severity: 'warning',
      category: 'food',
    },
  },
  {
    key: 'food-out',
    active: (s) => s.resources.foodKcal < 1,
    entry: {
      eventId: 'food-out',
      title: 'log.foodOutTitle',
      message: 'log.foodOut',
      severity: 'critical',
      category: 'food',
    },
  },
  {
    key: 'fuel-out',
    active: (s) => s.shelter.equipment.backupGenerator.installed && s.resources.fuelL <= 0,
    entry: {
      eventId: 'fuel-out',
      title: 'log.fuelOutTitle',
      message: 'log.fuelOut',
      severity: 'warning',
      category: 'power',
    },
  },
  {
    key: 'dehydrated',
    active: (s) => s.human.hydration < 30,
    reset: (s) => s.human.hydration > 50,
    entry: {
      eventId: 'dehydrated',
      title: 'log.dehydratedTitle',
      message: 'log.dehydrated',
      severity: 'critical',
      category: 'health',
    },
  },
  {
    key: 'starving',
    active: (s) => s.human.hunger >= 90,
    reset: (s) => s.human.hunger < 60,
    entry: {
      eventId: 'starving',
      title: 'log.starvingTitle',
      message: 'log.starving',
      severity: 'warning',
      category: 'health',
    },
  },
  {
    key: 'hypothermia',
    active: (s) => s.human.bodyTemperature < 35.5,
    reset: (s) => s.human.bodyTemperature > 36.3,
    entry: {
      eventId: 'hypothermia',
      title: 'log.hypothermiaTitle',
      message: 'log.hypothermia',
      severity: 'critical',
      category: 'health',
    },
  },
  {
    key: 'exhausted',
    active: (s) => s.human.fatigue >= 90,
    reset: (s) => s.human.fatigue < 60,
    entry: {
      eventId: 'exhausted',
      title: 'log.exhaustedTitle',
      message: 'log.exhausted',
      severity: 'warning',
      category: 'health',
    },
  },
  {
    key: 'health-critical',
    active: (s, c) => s.human.health < c.config.thresholds.criticalHealth,
    reset: (s, c) => s.human.health > c.config.thresholds.criticalHealth + 10,
    entry: {
      eventId: 'health-critical',
      title: 'log.healthCriticalTitle',
      message: 'log.healthCritical',
      severity: 'critical',
      category: 'health',
    },
  },
  {
    key: 'air-poor',
    active: (s) => s.shelter.airQuality < 35,
    reset: (s) => s.shelter.airQuality > 50,
    entry: {
      eventId: 'air-poor',
      title: 'log.airPoorTitle',
      message: 'log.airPoor',
      severity: 'warning',
      category: 'air',
    },
  },
  {
    key: 'cold',
    active: (s) => s.shelter.temperatureC < 12,
    reset: (s) => s.shelter.temperatureC > 14,
    entry: {
      eventId: 'cold',
      title: 'log.coldTitle',
      message: 'log.cold',
      severity: 'warning',
      category: 'air',
    },
  },
  {
    key: 'humid',
    active: (s) => s.shelter.humidity > 80,
    reset: (s) => s.shelter.humidity < 70,
    entry: {
      eventId: 'humid',
      title: 'log.humidTitle',
      message: 'log.humid',
      severity: 'info',
      category: 'air',
    },
  },
];

/** Logs each notice once when its condition starts, re-arming when it clears. Mutates the draft. */
export function checkThresholds(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
): LogDraft[] {
  const logs: LogDraft[] = [];
  for (const rule of NOTICES) {
    const flagged = draft.notices[rule.key] === true;
    if (!flagged && rule.active(draft, content)) {
      draft.notices[rule.key] = true;
      logs.push({
        ...rule.entry,
        title: say(rule.entry.title),
        message: say(rule.entry.message),
        origin: 'threshold',
      });
    } else if (
      flagged &&
      (rule.reset ? rule.reset(draft, content) : !rule.active(draft, content))
    ) {
      draft.notices[rule.key] = false;
    }
  }

  if (time.isDayStart && content.config.thresholds.milestoneDays.includes(time.dayIndex)) {
    logs.push({
      eventId: 'milestone',
      title: say('log.milestoneTitle', { days: time.dayIndex }),
      message: say('log.milestone', { days: content.scenario.durationDays - time.dayIndex }),
      severity: 'info',
      category: 'milestone',
      origin: 'threshold',
    });
  }
  return logs;
}
