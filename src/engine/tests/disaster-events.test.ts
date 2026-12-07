import { describe, expect, it } from 'vitest';
import type { EarthquakeParameters } from '../../types/config.types.ts';
import { createGame } from '../SimulationEngine.ts';
import { dailyChance, requirementsMet } from '../EventEngine.ts';
import { defaultContent, FULL_KIT, newGame, quietContent, run } from './helpers.ts';

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('Earthquake initial damage', () => {
  it('damages the structure and installed equipment', () => {
    const s = createGame({ seed: 5, purchased: FULL_KIT }, defaultContent);
    expect(s.shelter.structural).toBeLessThan(100);
    const conditions = FULL_KIT.filter((id) => id !== 'medicalSupplies').map(
      (id) => s.shelter.equipment[id].condition,
    );
    expect(Math.min(...conditions)).toBeLessThan(100);
    expect(s.events[0]?.eventId).toBe('earthquake');
  });

  it('structural reinforcement reduces but does not remove damage', () => {
    const plain = seeds.map(
      (seed) => createGame({ seed, purchased: [] }, defaultContent).shelter.structural,
    );
    const reinforced = seeds.map(
      (seed) =>
        createGame({ seed, purchased: ['structuralReinforcement'] }, defaultContent).shelter
          .structural,
    );
    expect(avg(reinforced)).toBeGreaterThan(avg(plain));
    expect(Math.min(...reinforced)).toBeLessThan(100);
  });

  it('reinforcement does not protect surface solar panels', () => {
    const plain = seeds.map((seed) =>
      createGame({ seed, purchased: ['solarPanels'] }, defaultContent),
    );
    const reinforced = seeds.map((seed) =>
      createGame({ seed, purchased: ['solarPanels', 'structuralReinforcement'] }, defaultContent),
    );
    // Solar damage comes first in catalogue order, so the same seed gives the same draw.
    expect(avg(reinforced.map((s) => s.shelter.equipment.solarPanels.condition))).toBeCloseTo(
      avg(plain.map((s) => s.shelter.equipment.solarPanels.condition)),
      0,
    );
  });

  it('scales damage with configured severity', () => {
    const mild = quietContent();
    const strong = quietContent((c) => {
      (c.scenario.disaster as unknown as EarthquakeParameters).severity = 1;
    });
    expect(createGame({ seed: 3, purchased: FULL_KIT }, mild).shelter.structural).toBe(100);
    expect(createGame({ seed: 3, purchased: FULL_KIT }, strong).shelter.structural).toBeLessThan(
      90,
    );
  });

  it('can cause leaks and supply losses', () => {
    const games = seeds.map((seed) =>
      createGame({ seed, purchased: ['waterTank'] }, defaultContent),
    );
    expect(games.some((s) => s.shelter.leakRateLph > 0)).toBe(true);
    expect(games.some((s) => s.events.some((e) => e.eventId === 'quake-supplies'))).toBe(true);
  });

  it('produces aftershocks that become rarer over time', () => {
    const early: number[] = [];
    const late: number[] = [];
    for (const seed of seeds.slice(0, 15)) {
      const s = run(newGame(FULL_KIT, {}, defaultContent, seed), 24 * 120, defaultContent);
      const shocks = s.events.filter((e) => e.eventId === 'aftershock');
      early.push(shocks.filter((e) => e.tick < 24 * 30).length);
      late.push(shocks.filter((e) => e.tick >= 24 * 90).length);
    }
    expect(avg(early)).toBeGreaterThan(avg(late));
  });
});

describe('Event generation', () => {
  const def = (id: string) => {
    const found = defaultContent.events.find((e) => e.id === id);
    if (!found) throw new Error(id);
    return found;
  };

  it('a poorly maintained filter is more likely to fail than a fresh one', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    const fresh = dailyChance(def('filtration-failure'), s, defaultContent);
    const worn = structuredClone(s);
    worn.shelter.equipment.waterFiltration.condition = 30;
    worn.shelter.equipment.waterFiltration.hoursSinceMaintenance = 2000;
    expect(dailyChance(def('filtration-failure'), worn, defaultContent)).toBeGreaterThan(fresh * 3);
  });

  it('untreated water sharply raises the risk of stomach illness', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    const exposed = structuredClone(s);
    exposed.human.untreatedWaterExposureL = 5;
    expect(dailyChance(def('gastro-illness'), exposed, defaultContent)).toBeGreaterThan(
      dailyChance(def('gastro-illness'), s, defaultContent) * 10,
    );
  });

  it('caps probabilities', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    s.human.untreatedWaterExposureL = 1000;
    s.shelter.humidity = 100;
    expect(dailyChance(def('gastro-illness'), s, defaultContent)).toBeLessThanOrEqual(
      def('gastro-illness').maxChancePerDay,
    );
  });

  it('never targets equipment that is not installed', () => {
    const s = newGame([], {}, quietContent());
    expect(requirementsMet(def('filtration-failure'), s)).toBe(false);
    expect(requirementsMet(def('electrical-fault'), s)).toBe(false);
    for (const seed of seeds.slice(0, 10)) {
      const g = run(newGame([], {}, defaultContent, seed), 24 * 60, defaultContent);
      expect(
        g.events.some(
          (e) => e.eventId === 'filtration-failure' || e.eventId === 'electrical-fault',
        ),
      ).toBe(false);
    }
  });

  it('respects cooldowns and the daily cap', () => {
    const s = run(newGame(FULL_KIT, {}, defaultContent, 11), 24 * 200, defaultContent);
    const random = s.events.filter((e) => e.origin === 'random');
    expect(random.length).toBeGreaterThan(0);
    const perDay = new Map<number, number>();
    for (const e of random)
      perDay.set(Math.floor(e.tick / 24), (perDay.get(Math.floor(e.tick / 24)) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(
      defaultContent.config.events.maxRandomEventsPerDay,
    );
    for (const event of defaultContent.events) {
      const ticks = random.filter((e) => e.eventId === event.id).map((e) => e.tick);
      for (let i = 1; i < ticks.length; i++) {
        expect(ticks[i]! - ticks[i - 1]!).toBeGreaterThanOrEqual(event.cooldownDays * 24);
      }
    }
  });
});
