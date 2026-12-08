import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome, SalvageItem } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { getCapacities } from '../ResourceEngine.ts';
import { salvageOf } from '../salvage.ts';
import { newGame, quietContent, run } from './helpers.ts';

/** Quiet content where every trip finds a cache and always brings back one of `ids`. */
function finding(ids: string[]): SimulationContent {
  return quietContent((c) => {
    const e = c.config.expedition;
    for (const key of Object.keys(e.weights) as ExpeditionOutcome[])
      e.weights[key] = key === 'cache' ? 1e6 : 0;
    e.rescuePerDay = 0;
    e.deathPerMissingHealth = 0;
    e.depletionPerTrip = 0;
    e.salvage.chance = { cache: 1, supplies: 1, scraps: 1 };
    e.salvage.items = e.salvage.items.filter((i: SalvageItem) => ids.includes(i.id));
  });
}

/** Sends the survivor out for water and lets the trip finish. */
function trip(s: SimulationState, content: SimulationContent): SimulationState {
  s = { ...s, resources: { ...s.resources, potableWaterL: 0 } };
  return run(s, content.config.expedition.durationHours + 1, content);
}

const start = (content: SimulationContent, kit: Parameters<typeof newGame>[0] = ['foodLittle']) =>
  run(newGame(kit, {}, content), 4, content);

describe('Equipment found outside', () => {
  it('a folding solar panel makes power by day without installed panels', () => {
    const content = finding(['foldingSolar']);
    const s = trip(start(content), content);
    expect(salvageOf(s.shelter)).toMatchObject({ solarW: 100, found: ['folding solar panel'] });
    expect(s.events.at(-1)?.message).toContain('folding solar panel');
    // Around noon the next day it feeds the shelter.
    const noon = run(s, 24 - (s.tick % 24) + 6, content);
    expect(noon.shelter.power.solarW).toBeGreaterThan(0);
  });

  it('takes its weight out of the pack and adds battery storage', () => {
    const content = finding(['powerStation']);
    const s0 = start(content);
    const before = getCapacities(s0.shelter.equipment, content, s0.shelter.salvage).batteryWh;
    const s = trip(s0, content);
    expect(getCapacities(s.shelter.equipment, content, s.shelter.salvage).batteryWh).toBe(
      before + 500,
    );
    const { carryKg, foodKcalPerKg } = content.config.expedition;
    const foodKg = (s.resources.foodKcal - s0.resources.foodKcal) / foodKcalPerKg;
    const waterKg = s.resources.potableWaterL;
    expect(foodKg + waterKg).toBeLessThanOrEqual(carryKg - 3.5 + 0.2);
  });

  it('only picks up what helps: one lantern, fuel only with a generator', () => {
    const content = finding(['lantern', 'fuelCan']);
    let s = start(content);
    s = trip(s, content);
    s = trip({ ...s, trips: { ...s.trips, nextAllowedTick: 0 } }, content);
    expect(salvageOf(s.shelter).found).toEqual(['crank lantern']);
    expect(s.resources.fuelL).toBe(0);
  });

  it('tools repair the most worn equipment; a radio replaces a broken one', () => {
    const tools = finding(['toolkit']);
    let s = start(tools, ['foodLittle', 'radio']);
    s.shelter.equipment.radio = { ...s.shelter.equipment.radio, failed: true, condition: 10 };
    s = trip(s, tools);
    expect(s.shelter.equipment.radio.failed).toBe(false);
    expect(s.shelter.equipment.radio.condition).toBeGreaterThanOrEqual(45);

    const radio = finding(['crankRadio']);
    const r = trip(start(radio), radio);
    expect(r.shelter.equipment.radio).toMatchObject({ installed: true, failed: false });
  });
});
