import type { EarthquakeParameters } from '../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import type { DisasterModule } from './DisasterRegistry.ts';
import type { LogDraft } from './log.ts';
import type { RandomGenerator } from './RandomGenerator.ts';
import { equipmentDefinition, isOperational } from './equipment.ts';
import { withdraw } from './ResourceEngine.ts';

/**
 * Earthquake scenario: the main shock at tick 0 and aftershocks that decay over time
 * (modified Omori law). All magnitudes, damage ranges and chances come from the scenario file.
 * Structural reinforcement reduces — never removes — damage to the shell and the equipment inside.
 */

export function earthquakeParameters(content: SimulationContent): EarthquakeParameters {
  return content.scenario.disaster as unknown as EarthquakeParameters;
}

function reinforcementFactor(draft: SimulationState, content: SimulationContent): number {
  if (!isOperational(draft.shelter.equipment.structuralReinforcement)) return 1;
  return (
    1 - (equipmentDefinition('structuralReinforcement', content).params.quakeDamageReduction ?? 0)
  );
}

interface ShockOptions {
  /** 1 for the main shock; the aftershock's damage scale otherwise. */
  scale: number;
  label: string;
}

/** Applies one shock. Mutates the draft and returns the consequences to log. */
function applyShock(
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
  { scale, label }: ShockOptions,
): LogDraft[] {
  const p = earthquakeParameters(content);
  const sh = draft.shelter;
  const intensity = p.severity * scale;
  const reinforced = reinforcementFactor(draft, content);
  const consequences: string[] = [];
  const logs: LogDraft[] = [];

  // Structure.
  const structuralLoss =
    rng.range(p.structuralDamage.min, p.structuralDamage.max) * intensity * reinforced;
  sh.structural = Math.max(0, sh.structural - structuralLoss);
  sh.seepage += structuralLoss * 0.02;
  if (structuralLoss >= 1) consequences.push(`structure −${Math.round(structuralLoss)}%`);

  // Equipment (fixed catalogue order keeps the random sequence deterministic).
  for (const def of content.catalog) {
    const eq = sh.equipment[def.id];
    if (!eq.installed || def.kind === 'supply' || def.quakeVulnerability <= 0) continue;
    const protection = def.protectedByReinforcement ? reinforced : 1;
    const exposure = def.quakeVulnerability * intensity * protection;
    const damage = rng.range(p.equipmentDamage.min, p.equipmentDamage.max) * exposure;
    eq.condition = Math.max(0, eq.condition - damage);
    const failed = rng.chance(p.equipmentFailureChance * exposure) || eq.condition <= 0;
    if (failed && !eq.failed) {
      eq.failed = true;
      logs.push({
        eventId: `quake-failure-${def.id}`,
        title: `${def.name} knocked out`,
        message: `${label} left the ${def.name.toLowerCase()} out of service. It needs repair.`,
        severity: 'warning',
        category: 'equipment',
        origin: 'disaster',
      });
    } else if (damage >= 5) {
      consequences.push(`${def.name.toLowerCase()} damaged`);
    }
  }

  // Water infrastructure.
  if (sh.equipment.waterTank.installed && sh.leakRateLph === 0) {
    if (rng.chance(p.waterLeakChance * intensity * reinforced)) {
      sh.leakRateLph = p.leakLitersPerHour;
      logs.push({
        eventId: 'quake-leak',
        title: 'Water tank leaking',
        message: `${label} cracked a tank fitting. Stored water is leaking until the tank is repaired.`,
        severity: 'warning',
        category: 'water',
        origin: 'disaster',
      });
    }
  }

  return [
    {
      eventId: scale >= 1 ? 'earthquake' : 'aftershock',
      title: label,
      message:
        consequences.length > 0
          ? `Damage: ${consequences.join(', ')}.`
          : 'The shelter held. No significant damage.',
      severity: scale >= 1 ? 'critical' : structuralLoss >= 3 ? 'warning' : 'info',
      category: 'disaster',
      origin: 'disaster',
    },
    ...logs,
  ];
}

export const earthquakeModule: DisasterModule = {
  type: 'earthquake',

  applyInitialImpact(draft, content, rng) {
    const p = earthquakeParameters(content);
    const logs = applyShock(draft, content, rng, {
      scale: 1,
      label: `Earthquake — magnitude ${p.magnitude.toFixed(1)}`,
    });
    const r = draft.resources;

    const potableLost = withdraw(
      r,
      'potableWaterL',
      r.potableWaterL * rng.range(p.potableLossFraction.min, p.potableLossFraction.max),
    );
    const foodLost = withdraw(
      r,
      'foodKcal',
      r.foodKcal * rng.range(p.foodLossFraction.min, p.foodLossFraction.max),
    );
    if (potableLost > 0 || foodLost > 0) {
      logs.push({
        eventId: 'quake-supplies',
        title: 'Supplies lost',
        message: `Falling shelves destroyed ${Math.round(potableLost)} L of bottled water and ${Math.round(foodLost / 1000)}k kcal of food.`,
        severity: 'warning',
        category: 'food',
        origin: 'disaster',
      });
    }

    if (rng.chance(p.injuryChance * p.severity)) {
      draft.human.injury = rng.range(p.injury.min, p.injury.max);
      logs.push({
        eventId: 'quake-injury',
        title: 'Injured during the quake',
        message: 'You were hit by falling debris on the way in. Injuries will heal slowly.',
        severity: 'warning',
        category: 'health',
        origin: 'disaster',
      });
    }
    return logs;
  },

  stepHour(draft, content, rng, time) {
    const a = earthquakeParameters(content).aftershocks;
    const days = time.tick / 24;
    const ratePerHour = a.productivity / (days + a.c) ** a.p / 24;
    // Always draw, so the random sequence does not depend on the cooldown.
    const roll = rng.next();
    const last = draft.disaster.lastAftershockTick;
    if (time.tick === 0 || (last !== null && time.tick - last < a.minHoursBetween)) return [];
    if (roll >= ratePerHour) return [];

    const scale = rng.range(a.damageScale.min, a.damageScale.max);
    const magnitude = earthquakeParameters(content).magnitude - 2.6 + scale * 3;
    draft.disaster.aftershocks += 1;
    draft.disaster.lastAftershockTick = time.tick;
    return applyShock(draft, content, rng, {
      scale,
      label: `Aftershock — magnitude ${magnitude.toFixed(1)}`,
    });
  },
};
