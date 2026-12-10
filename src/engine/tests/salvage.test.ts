import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome, SalvageItem } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { getCapacities } from '../ResourceEngine.ts';
import { lanternCharge, lanternLit, salvageOf, salvageSolarW } from '../salvage.ts';
import { workEfficiency } from '../ShelterEngine.ts';
import { getTimeInfo, hoursUntilNextDay } from '../TimeEngine.ts';
import {
  claimTripBonus,
  crankLantern,
  setDecisions,
  tripBonusBlocker,
} from '../SimulationEngine.ts';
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
    expect(salvageOf(s.shelter)).toMatchObject({ solarW: 200, found: ['folding solar panel'] });
    expect(s.events.at(-1)?.message).toContain('folding solar panel');
    // Around noon the next day it feeds the shelter.
    const noon = run(s, 24 - (s.tick % 24) + 6, content);
    expect(noon.shelter.power.solarW).toBeGreaterThan(0);
  });

  it('with a power station, the noon surplus keeps the lights on into the evening', () => {
    const content = finding(['foldingSolar', 'powerStation']);
    let s = trip(start(content), content);
    // Keep searching until both the panel and the power station turned up.
    for (let i = 0; i < 8 && new Set(salvageOf(s.shelter).found).size < 2; i++)
      s = trip({ ...s, trips: { ...s.trips, nextAllowedTick: 0 } }, content);
    expect(new Set(salvageOf(s.shelter).found).size).toBe(2);
    s = run(s, hoursUntilNextDay(s.tick), content); // Midnight,
    s = { ...s, resources: { ...s.resources, batteryWh: 0 } }; // with a flat battery.
    let charged = 0;
    let litAfterDark = 0;
    for (let h = 0; h < 24; h++) {
      s = run(s, 1, content);
      charged = Math.max(charged, s.resources.batteryWh);
      const { hourOfDay } = getTimeInfo(s.tick, content.scenario);
      if (hourOfDay >= 18 && !s.human.asleep && (s.shelter.power.loads.lights ?? 0) >= 1)
        litAfterDark++;
    }
    expect(charged).toBeGreaterThan(0);
    expect(litAfterDark).toBeGreaterThan(0);
  });

  it('a panel found in an older save gets the current rating', () => {
    const content = finding(['foldingSolar']);
    const s = trip(start(content), content);
    const old = { ...s.shelter, salvage: { ...salvageOf(s.shelter), solarW: 100 } };
    expect(salvageSolarW(old, content)).toBe(200);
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

  it('a found lantern is lit from Orders and lights work in a blackout', () => {
    const content = finding(['lantern']);
    const lanternLitC = (x: SimulationState) => lanternLit(x, content);
    let s = start(content);
    expect(lanternLitC(s)).toBe(false); // Nothing found yet.
    s = trip(s, content);
    expect(lanternLitC(s)).toBe(true); // Lit as it comes in.
    const blackout = {
      ...s.shelter,
      power: { ...s.shelter.power, loads: { ...s.shelter.power.loads, lights: 0, essentials: 0 } },
    };
    const work = { physicalCondition: 100, fatigue: 0, injury: 0 };
    expect(workEfficiency(work, blackout, content, lanternLitC(s))).toBe(1);

    const out = setDecisions(s, { lantern: false }, content);
    expect(lanternLitC(out)).toBe(false);
    expect(workEfficiency(work, blackout, content, lanternLitC(out))).toBe(
      content.config.shelter.equipment.darkRepairFactor,
    );
    // Other orders leave it as it is; older saves without the order count it as lit.
    expect(lanternLitC(setDecisions(out, { heating: 'low' }, content))).toBe(false);
    const older = { ...s.decisions };
    delete older.lantern;
    expect(lanternLitC({ ...s, decisions: older })).toBe(true);

    const later = run(out, 5, content);
    expect(later.decisionHistory.at(-1)?.decisions.lantern).toBe(false);
  });

  it('a lit lantern runs down hour by hour, goes dark, and is cranked back by hand', () => {
    const content = finding(['lantern']);
    const full = content.config.shelter.lantern.chargeHours;
    let s = trip(start(content), content);
    // Lit as it comes in, and already burning since.
    const left = lanternCharge(s.shelter, content);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(full);
    // It burns only while the survivor is up: run until it is out.
    for (let h = 0; h < 72 && lanternCharge(s.shelter, content) > 0; h++) {
      const before = lanternCharge(s.shelter, content);
      const next = run(s, 1, content);
      if (next.human.asleep) expect(lanternCharge(next.shelter, content)).toBe(before);
      s = next;
    }
    expect(lanternCharge(s.shelter, content)).toBe(0);
    expect(lanternLit(s, content)).toBe(false);
    expect(s.events.some((e) => e.eventId === 'lantern-dark')).toBe(true);

    // Put out, it keeps its charge.
    while (s.human.asleep) s = run(s, 1, content);
    const fatigue = s.human.fatigue;
    const cranked = crankLantern(s, content);
    expect(lanternCharge(cranked.shelter, content)).toBe(full);
    expect(cranked.human.fatigue).toBeCloseTo(
      fatigue + content.config.shelter.lantern.crankFatigue,
    );
    expect(crankLantern(cranked, content)).toBe(cranked); // Already full.
    const kept = run(setDecisions(cranked, { lantern: false }, content), 4, content);
    expect(lanternCharge(kept.shelter, content)).toBe(full);

    // Recorded, so a replay cranks it at the same hour.
    expect(kept.decisionHistory.find((r) => r.tick === cranked.tick)?.crankLantern).toBe(true);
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
