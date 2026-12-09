import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { advance } from '../SimulationEngine.ts';
import { newGame, quietContent, run } from './helpers.ts';

/** Quiet content where trips always end with `outcome`. */
function onlyOutcome(outcome: ExpeditionOutcome): SimulationContent {
  return quietContent((c) => {
    const w = c.config.expedition.weights;
    for (const key of Object.keys(w) as ExpeditionOutcome[]) w[key] = key === outcome ? 1e6 : 0;
    c.config.expedition.rescuePerDay = 0;
    c.config.expedition.deathPerMissingHealth = 0;
    c.config.expedition.depletionPerTrip = 0;
  });
}

/** A game at 10:00 on day 1 with no water left. */
function outOfWater(content: SimulationContent): SimulationState {
  let s = run(newGame(['foodLittle'], {}, content), 4, content);
  s = { ...s, resources: { ...s.resources, potableWaterL: 0 } };
  return s;
}

describe('Forced trips outside', () => {
  const content = onlyOutcome('supplies');
  const hours = content.config.expedition.durationHours;

  it('leaves the shelter as soon as water runs out', () => {
    const s = run(outOfWater(content), 1, content);
    expect(s.expedition).toMatchObject({ reason: 'water' });
    expect(s.trips.count).toBe(1);
    expect(s.events.some((e) => e.eventId === 'expedition-depart')).toBe(true);
  });

  it('waits for morning instead of leaving at night', () => {
    let s = run(newGame(['foodLittle'], {}, content), 17, content); // 23:00
    s = { ...s, resources: { ...s.resources, potableWaterL: 0 } };
    s = run(s, 3, content);
    expect(s.expedition).toBeNull();
    expect(s.trips.count).toBe(0);
  });

  it('does not eat from the stores or heat the shelter while away', () => {
    let s = run(outOfWater(content), 1, content);
    s = { ...s, decisions: { ...s.decisions, heating: 'high' } };
    const food = s.resources.foodKcal;
    s = run(s, 3, content);
    expect(s.expedition).not.toBeNull();
    expect(s.resources.foodKcal).toBe(food);
    expect(s.shelter.power.loads.heating).toBe(1);
    // Essentials only, with the lights off.
    const p = content.config.shelter.power;
    expect(s.shelter.power.demandW).toBe(p.essentialsW - p.lightsW);
  });

  it('comes back after the trip with supplies', () => {
    const s0 = outOfWater(content);
    const s = run(s0, hours, content);
    expect(s.expedition).toBeNull();
    expect(s.resources.potableWaterL).toBeGreaterThan(s0.resources.potableWaterL);
    expect(s.events.some((e) => e.eventId === 'expedition-supplies')).toBe(true);
  });

  it('brings back no more than fits in a pack, even from a full storeroom', () => {
    const cache = onlyOutcome('cache');
    const { carryKg, foodKcalPerKg } = cache.config.expedition;
    for (const seed of [1, 2, 3, 4, 5]) {
      const s0 = { ...outOfWater(cache), seed };
      const s = run(s0, cache.config.expedition.durationHours, cache);
      const waterKg = s.resources.potableWaterL - s0.resources.potableWaterL;
      const foodKg = (s.resources.foodKcal - s0.resources.foodKcal) / foodKcalPerKg;
      expect(waterKg).toBeGreaterThan(0);
      expect(waterKg + foodKg).toBeLessThanOrEqual(carryKg + 0.1);
    }
  });

  it('pauses playback on departure and return', () => {
    const result = advance(outOfWater(content), 48, content, { stopOnCritical: true });
    expect(result.interruptedBy).toBe('critical-event');
    expect(result.state.expedition).not.toBeNull();
  });

  it('rests before trying again after an empty-handed trip', () => {
    const empty = onlyOutcome('nothing');
    let s = run(outOfWater(empty), empty.config.expedition.durationHours, empty);
    expect(s.expedition).toBeNull();
    expect(s.trips.nextAllowedTick).toBeGreaterThan(s.tick);
    s = run(s, 3, empty);
    expect(s.trips.count).toBe(1);
  });

  it('can end the game either way', () => {
    const rescued = onlyOutcome('rescued');
    const r = run(outOfWater(rescued), 24, rescued);
    expect(r.status).toBe('rescued');
    expect(r.human.alive).toBe(true);

    const killed = onlyOutcome('killed');
    const k = run(outOfWater(killed), 24, killed);
    expect(k.status).toBe('deceased');
    expect(k.human.causeOfDeath).toBe('an accident outside the shelter');
  });

  it('can hurt the survivor', () => {
    const hurt = onlyOutcome('injured');
    const s = run(outOfWater(hurt), hurt.config.expedition.durationHours, hurt);
    expect(s.human.injury).toBeGreaterThanOrEqual(hurt.config.expedition.injury[0]);
  });
});
