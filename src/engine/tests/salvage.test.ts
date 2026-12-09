import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome, SalvageItem } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { getCapacities } from '../ResourceEngine.ts';
import { lanternLit, salvageOf } from '../salvage.ts';
import { workEfficiency } from '../ShelterEngine.ts';
import { claimTripBonus, replay, setDecisions, tripBonusBlocker } from '../SimulationEngine.ts';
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

  it('a found lantern is lit from Orders, lights work in a blackout, and replays', () => {
    const content = finding(['lantern']);
    let s = start(content);
    expect(lanternLit(s)).toBe(false); // Nothing found yet.
    s = trip(s, content);
    expect(lanternLit(s)).toBe(true); // Lit as it comes in.
    const blackout = {
      ...s.shelter,
      power: { ...s.shelter.power, loads: { ...s.shelter.power.loads, essentials: 0 } },
    };
    const work = { physicalCondition: 100, fatigue: 0, injury: 0 };
    expect(workEfficiency(work, blackout, content, lanternLit(s))).toBe(1);

    const out = setDecisions(s, { lantern: false }, content);
    expect(lanternLit(out)).toBe(false);
    expect(workEfficiency(work, blackout, content, lanternLit(out))).toBe(
      content.config.shelter.equipment.darkRepairFactor,
    );
    // Other orders leave it as it is; older saves without the order count it as lit.
    expect(lanternLit(setDecisions(out, { heating: 'low' }, content))).toBe(false);
    const older = { ...s.decisions };
    delete older.lantern;
    expect(lanternLit({ ...s, decisions: older })).toBe(true);

    const later = run(out, 5, content);
    const again = replay(
      { seed: 42, purchased: ['foodLittle'] },
      later.decisionHistory,
      later.tick,
      content,
    );
    expect(lanternLit(again)).toBe(false);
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

describe('Relief crate (reward of the optional video)', () => {
  const crateContent = () => {
    const content = finding(['lantern', 'crankRadio']);
    content.config.expedition.salvage.chance = { cache: 0, supplies: 0, scraps: 0 };
    return content;
  };

  it('brings back one sure find on top of the pack, recorded for replays', () => {
    const content = crateContent();
    let s = start(content);
    s = run({ ...s, resources: { ...s.resources, potableWaterL: 0 } }, 2, content);
    expect(s.expedition).not.toBeNull();
    expect(tripBonusBlocker(s)).toBeNull();
    s = claimTripBonus(s);
    expect(tripBonusBlocker(s)).not.toBeNull();
    const back = run(s, content.config.expedition.durationHours, content);
    expect(back.expedition).toBeNull();
    const message = back.events.filter((e) => e.category === 'expedition').at(-1)?.message ?? '';
    expect(message).toContain('relief crate');
    const gotTool = salvageOf(back.shelter).lantern || back.shelter.equipment.radio.installed;
    const gotRations = message.includes('field rations');
    expect(gotTool || gotRations).toBe(true);

    // Recorded for replays.
    expect(back.decisionHistory.some((r) => r.tripBonus)).toBe(true);
  });

  it('cannot be claimed when nobody is outside', () => {
    const content = crateContent();
    const s = start(content);
    expect(tripBonusBlocker(s)).not.toBeNull();
    expect(claimTripBonus(s)).toBe(s);
  });
});
