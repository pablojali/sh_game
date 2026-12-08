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

  it('hits surface equipment harder than equipment inside', () => {
    const games = seeds.map((seed) =>
      createGame({ seed, purchased: ['rainCollector', 'batteryStorage'] }, defaultContent),
    );
    const cond = (id: 'rainCollector' | 'batteryStorage') =>
      avg(games.map((s) => s.shelter.equipment[id].condition));
    expect(cond('rainCollector')).toBeLessThan(cond('batteryStorage'));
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

  it('can cause supply losses', () => {
    const games = seeds.map((seed) =>
      createGame({ seed, purchased: ['waterLittle'] }, defaultContent),
    );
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

  it('a neglected rain filter is more likely to clog than a fresh one', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    const fresh = dailyChance(def('collector-clog'), s, defaultContent);
    const worn = structuredClone(s);
    worn.shelter.equipment.rainCollector.hoursSinceMaintenance = 2000;
    expect(dailyChance(def('collector-clog'), worn, defaultContent)).toBeGreaterThan(fresh * 3);
  });

  it('damp conditions raise the risk of stomach illness', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    const damp = structuredClone(s);
    damp.shelter.humidity = 95;
    expect(dailyChance(def('gastro-illness'), damp, defaultContent)).toBeGreaterThan(
      dailyChance(def('gastro-illness'), s, defaultContent),
    );
  });

  it('caps probabilities', () => {
    const s = newGame(FULL_KIT, {}, quietContent());
    s.shelter.humidity = 100;
    s.human.health = 0;
    s.human.physicalCondition = 0;
    expect(dailyChance(def('gastro-illness'), s, defaultContent)).toBeLessThanOrEqual(
      def('gastro-illness').maxChancePerDay,
    );
  });

  it('never targets equipment that is not installed', () => {
    const s = newGame([], {}, quietContent());
    expect(requirementsMet(def('collector-clog'), s)).toBe(false);
    expect(requirementsMet(def('electrical-fault'), s)).toBe(false);
    for (const seed of seeds.slice(0, 10)) {
      const g = run(newGame([], {}, defaultContent, seed), 24 * 60, defaultContent);
      expect(
        g.events.some((e) => e.eventId === 'collector-clog' || e.eventId === 'electrical-fault'),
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
