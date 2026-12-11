import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { outcomeWeights, packWeight, tripSuppliesShort } from '../ExpeditionEngine.ts';
import { rescueSweeps } from '../RadioEngine.ts';
import { goOutside, goOutsideBlocker, replay } from '../SimulationEngine.ts';
import { newGame, quietContent, run } from './helpers.ts';

const KIT = ['solarPanels', 'batteryStorage', 'radio', 'foodLots', 'waterLots'] as const;

/** Quiet content where trips always end with `outcome` (no small mishaps unless asked). */
function onlyOutcome(outcome: ExpeditionOutcome, patch?: (c: SimulationContent) => void) {
  return quietContent((c) => {
    const e = c.config.expedition;
    for (const key of Object.keys(e.weights) as ExpeditionOutcome[])
      e.weights[key] = key === outcome ? 1e6 : 0;
    e.rescuePerDay = 0;
    e.deathPerMissingHealth = 0;
    e.depletionPerTrip = 0;
    e.signals.rescueWeightPerSignal = 0;
    e.incidents.chancePerHour = 0;
    c.config.radio.sweeps.rescueWeight = 0;
    patch?.(c);
  });
}

/** 08:00 on day 3, at home, with a full larder. */
function morning(content: SimulationContent, seed = 3): SimulationState {
  return run(newGame([...KIT], {}, content, seed), 2 * 24 + 2, content);
}

describe('Planning a trip', () => {
  const content = onlyOutcome('nothing');
  const { supplies, carryKg } = content.config.expedition;

  it('takes the water and the ration from the stores when the hatch opens', () => {
    const s0 = morning(content);
    const out = goOutside(s0, content, { hours: 4, objective: 'supplies' });
    expect(out.resources.potableWaterL).toBeCloseTo(s0.resources.potableWaterL - supplies.waterL);
    expect(out.resources.foodKcal).toBeCloseTo(s0.resources.foodKcal - supplies.rationKcal);
    expect(out.expedition).toMatchObject({
      reason: 'voluntary',
      objective: 'supplies',
      returnTick: s0.tick + 4,
      pack: { waterL: supplies.waterL, foodKcal: supplies.rationKcal },
    });
    expect(packWeight(out.expedition!.pack!, content)).toBeLessThanOrEqual(carryKg);
  });

  it('goes out anyway when the shelter cannot spare the supplies, with what there is', () => {
    const s0 = morning(content);
    const dry = { ...s0, resources: { ...s0.resources, potableWaterL: 1.2 } };
    expect(tripSuppliesShort(dry, content)).toMatch(/2 L of drinking water.*1\.2 L/);
    expect(goOutsideBlocker(dry, content)).toBeNull();
    const out = goOutside(dry, content);
    expect(out.expedition?.pack?.waterL).toBeCloseTo(1.2);
    expect(out.resources.potableWaterL).toBeCloseTo(0);
    expect(out.events.at(-1)?.message).toMatch(/the last 1\.2 L of water and a food ration/);
    const hungry = { ...s0, resources: { ...s0.resources, foodKcal: 400 } };
    expect(tripSuppliesShort(hungry, content)).toMatch(/food ration.*400 kcal/);
    expect(goOutside(hungry, content).expedition?.pack?.foodKcal).toBeCloseTo(400);
    // Nothing at all, and weak from it: still free to go.
    const empty = {
      ...s0,
      human: { ...s0.human, energy: 5 },
      resources: { ...s0.resources, potableWaterL: 1, foodKcal: 0 },
    };
    expect(goOutsideBlocker(empty, content)).toBeNull();
    expect(goOutside(empty, content).expedition).not.toBeNull();
    // Weak with a full larder: rest first.
    const weak = { ...s0, human: { ...s0.human, energy: 5 } };
    expect(goOutsideBlocker(weak, content)).toMatch(/weak/);
  });

  it('refuses a length that is not offered', () => {
    const s0 = morning(content);
    expect(goOutside(s0, content, { hours: 9, objective: 'supplies' })).toBe(s0);
  });

  it('lasts exactly the chosen hours and uses up all the supplies on the way', () => {
    for (const hours of content.config.expedition.durations) {
      const out = goOutside(morning(content), content, { hours, objective: 'supplies' });
      const almost = run(out, hours - 1, content);
      expect(almost.expedition).not.toBeNull();
      const back = run(almost, 1, content);
      expect(back.expedition).toBeNull();
      const report = back.trips.last!;
      expect(report.hours).toBe(hours);
      // All of it drunk and eaten on the way, however long the trip: nothing comes back.
      expect(report.consumed.waterL).toBeCloseTo(supplies.waterL);
      expect(report.consumed.foodKcal).toBeCloseTo(supplies.rationKcal);
      expect(almost.expedition!.pack!.waterL).toBeCloseTo(supplies.waterL / hours);
    }
  });

  it('never brings back more than the pack holds', () => {
    const cache = onlyOutcome('cache', (c) => {
      c.config.expedition.findLoad.cache = [1, 1];
      c.config.expedition.salvage.chance.cache = 1;
    });
    for (let seed = 1; seed <= 12; seed++) {
      const s0 = morning(cache, seed);
      const out = goOutside(s0, cache, { hours: 6, objective: 'supplies' });
      const report = run(out, 6, cache).trips.last!;
      const found = report.found.reduce((sum, f) => sum + f.kg, 0);
      expect(found).toBeLessThanOrEqual(carryKg + 0.1);
      expect(report.packKg).toBeLessThanOrEqual(report.capacityKg + 0.1);
      expect(report.capacityKg).toBe(carryKg);
    }
  });

  it('a longer trip finds more and faces more danger, but not in proportion', () => {
    const s0 = morning(quietContent());
    const plain = quietContent();
    const weights = (hours: number) =>
      outcomeWeights(goOutside(s0, plain, { hours, objective: 'supplies' }), plain);
    const short = weights(2);
    const long = weights(6);
    expect(long.cache / short.cache).toBeGreaterThan(1);
    expect(long.cache / short.cache).toBeLessThan(3);
    expect(long.killed / short.killed).toBeCloseTo(3);
    expect(long.injured / short.injured).toBeCloseTo(3);
  });

  it('a signal trip finds less but is likelier to meet a rescue team', () => {
    const plain = quietContent();
    const s0 = morning(plain);
    const supplies = outcomeWeights(
      goOutside(s0, plain, { hours: 4, objective: 'supplies' }),
      plain,
    );
    const signals = outcomeWeights(goOutside(s0, plain, { hours: 4, objective: 'signals' }), plain);
    expect(signals.rescued).toBeGreaterThan(supplies.rescued);
    expect(signals.cache).toBeLessThan(supplies.cache);
    expect(signals.supplies).toBeLessThan(supplies.supplies);
  });

  it('a signal trip leaves signals and may learn of an upcoming rescue sweep', () => {
    const c = onlyOutcome('nothing', (x) => {
      x.config.expedition.objectives.signals.evidencePerHour = 1;
    });
    const s0 = morning(c);
    expect(s0.radio.knownSweeps).toEqual([]);
    const back = run(goOutside(s0, c, { hours: 4, objective: 'signals' }), 4, c);
    expect(back.trips.signals).toBeGreaterThan(0);
    expect(back.radio.knownSweeps).toEqual([rescueSweeps(back.seed, c)[0]]);
    expect(back.trips.last!.discoveries.join(' ')).toMatch(/army marker/);
    // The trip's details are in the log, for the journal.
    const log = back.events.filter((e) => e.eventId === 'expedition-nothing').at(-1)!.message;
    expect(log).toMatch(/army marker/);
    expect(log).toMatch(/You left signals/);
    // Signals left behind make later trips likelier to end in rescue.
    const withSignals = quietContent();
    const later = goOutside(
      { ...back, trips: { ...back.trips, nextAllowedTick: 0 } },
      withSignals,
      { hours: 4, objective: 'supplies' },
    );
    const without = { ...later, trips: { ...later.trips, signals: 0 } };
    expect(outcomeWeights(later, withSignals).rescued).toBeGreaterThan(
      outcomeWeights(without, withSignals).rescued,
    );
  });

  it('replays a planned trip exactly, and older saves with the default plan', () => {
    const plain = quietContent();
    const s0 = morning(plain);
    const out = run(goOutside(s0, plain, { hours: 2, objective: 'signals' }), 30, plain);
    expect(out.decisionHistory.at(-1)?.goOutside).toEqual({ hours: 2, objective: 'signals' });
    const options = { seed: 3, purchased: [...KIT] };
    expect(replay(options, out.decisionHistory, out.tick, plain)).toEqual(out);

    const old = out.decisionHistory.map((r) => (r.goOutside ? { ...r, goOutside: true } : r));
    const fromOld = replay(options, old, s0.tick + 1, plain);
    expect(fromOld.expedition).toMatchObject({
      objective: 'supplies',
      returnTick: s0.tick + plain.config.expedition.durationHours,
    });
  });
});
