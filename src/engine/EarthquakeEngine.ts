import { midSentence, num, say, tell } from './text.ts';
import type { EarthquakeParameters } from '../types/config.types.ts';
import { injure } from './HumanEngine.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import type { DisasterModule } from './DisasterRegistry.ts';
import type { LogDraft } from './log.ts';
import type { RandomGenerator } from './RandomGenerator.ts';
import { withdraw } from './ResourceEngine.ts';

/**
 * Earthquake scenario: the main shock at tick 0 and aftershocks that decay over time
 * (modified Omori law). All magnitudes, damage ranges and chances come from the scenario file.
 */

export function earthquakeParameters(content: SimulationContent): EarthquakeParameters {
  return content.scenario.disaster as unknown as EarthquakeParameters;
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
  const consequences: string[] = [];
  const logs: LogDraft[] = [];

  // Structure.
  const structuralLoss = rng.range(p.structuralDamage.min, p.structuralDamage.max) * intensity;
  sh.structural = Math.max(0, sh.structural - structuralLoss);
  sh.seepage += structuralLoss * 0.02;
  if (structuralLoss >= 1)
    consequences.push(
      tell(content.story, 'log', 'structureLoss', { amount: Math.round(structuralLoss) }),
    );

  // Equipment (fixed catalogue order keeps the random sequence deterministic).
  for (const def of content.catalog) {
    const eq = sh.equipment[def.id];
    if (!eq.installed || def.kind === 'supply' || def.quakeVulnerability <= 0) continue;
    const exposure = def.quakeVulnerability * intensity;
    const damage = rng.range(p.equipmentDamage.min, p.equipmentDamage.max) * exposure;
    eq.condition = Math.max(0, eq.condition - damage);
    const failed = rng.chance(p.equipmentFailureChance * exposure) || eq.condition <= 0;
    if (failed && !eq.failed) {
      eq.failed = true;
      logs.push({
        eventId: `quake-failure-${def.id}`,
        title: tell(content.story, 'log', 'knockedOutTitle', { name: def.name }),
        message: tell(content.story, 'log', 'knockedOut', {
          shock: label,
          name: midSentence(def.name),
        }),
        severity: 'warning',
        category: 'equipment',
        origin: 'disaster',
      });
    } else if (damage >= 5) {
      consequences.push(tell(content.story, 'log', 'damaged', { name: midSentence(def.name) }));
    }
  }

  return [
    {
      eventId: scale >= 1 ? 'earthquake' : 'aftershock',
      title: label,
      message:
        consequences.length > 0
          ? tell(content.story, 'log', 'shockDamage', {
              list: consequences.join(say('log.listSeparator')),
            })
          : tell(content.story, 'log', 'shockHeld'),
      severity: scale >= 1 ? 'critical' : structuralLoss >= 3 ? 'warning' : 'info',
      category: 'disaster',
      origin: 'disaster',
    },
    ...logs,
  ];
}

export const earthquakeModule: DisasterModule = {
  type: 'earthquake',
  shakes: ['earthquake', 'aftershock'],

  applyInitialImpact(draft, content, rng) {
    const p = earthquakeParameters(content);
    const logs = applyShock(draft, content, rng, {
      scale: 1,
      label: tell(content.story, 'log', 'quakeTitle', { magnitude: num(p.magnitude, 1) }),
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
        title: tell(content.story, 'log', 'suppliesLostTitle'),
        message: tell(content.story, 'log', 'suppliesLost', {
          water: Math.round(potableLost),
          food: Math.round(foodLost / 1000),
        }),
        severity: 'warning',
        category: 'food',
        origin: 'disaster',
      });
    }

    if (rng.chance(p.injuryChance * p.severity)) {
      const lost = injure(draft.human, rng.range(p.injury.min, p.injury.max), content.config);
      logs.push({
        eventId: 'quake-injury',
        title: tell(content.story, 'log', 'quakeInjuryTitle'),
        message: tell(content.story, 'log', 'quakeInjury', { amount: lost }),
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
      label: tell(content.story, 'log', 'aftershockTitle', { magnitude: num(magnitude, 1) }),
    });
  },
};
