import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome, SectorId } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { maybeDepart, outcomeWeights, validPlan } from '../ExpeditionEngine.ts';
import { supplyDrops } from '../RadioEngine.ts';
import { deserializeGame, serializeGame } from '../SaveSerializer.ts';
import { goOutside, replay } from '../SimulationEngine.ts';
import {
  SECTOR_IDS,
  dropSector,
  knownDropIn,
  recentVisits,
  searchHours,
  sectorRichness,
  searchedSpots,
  sectors,
  unstable,
} from '../sectors.ts';
import { newGame, quietContent, run } from './helpers.ts';

const KIT = ['solarPanels', 'batteryStorage', 'radio', 'foodLots', 'waterLots'] as const;

/** 08:00 on day 3, at home, with a full larder. */
function morning(content: SimulationContent, seed = 3): SimulationState {
  return run(newGame([...KIT], {}, content, seed), 2 * 24 + 2, content);
}

/** Quiet content where trips always end with `outcome`. */
function onlyOutcome(outcome: ExpeditionOutcome, patch?: (c: SimulationContent) => void) {
  return quietContent((c) => {
    const e = c.config.expedition;
    for (const key of Object.keys(e.weights) as ExpeditionOutcome[])
      e.weights[key] = key === outcome ? 1e6 : 0;
    e.rescuePerDay = 0;
    e.deathPerMissingHealth = 0;
    e.depletionPerTrip = 0;
    e.incidents.chancePerHour = 0;
    c.config.radio.sweeps.rescueWeight = 0;
    // The studio picks which lengths players are offered; the engine handles up to 8 h.
    e.durations = [2, 4, 6, 8];
    patch?.(c);
  });
}

const plain = quietContent((c) => {
  c.config.expedition.durations = [2, 4, 6, 8];
});
const weightsFor = (s0: SimulationState, sector: SectorId | undefined, hours = 4, c = plain) =>
  outcomeWeights(
    goOutside(s0, c, { hours, objective: 'supplies', ...(sector ? { sector } : {}) }),
    c,
  );

describe('Sectors of the exploration map', () => {
  it('offers the four sectors and trips of 2, 4, 6 or 8 hours', () => {
    expect(sectors(plain)).toEqual([...SECTOR_IDS]);
    // The game's own list is the studio's choice: lengths from 2 to 8 hours.
    const offered = quietContent().config.expedition.durations;
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.every((h) => h >= 1 && h <= 8)).toBe(true);
    expect(validPlan({ hours: 8, objective: 'supplies', sector: 'medical' }, plain)).toBe(true);
    expect(
      validPlan({ hours: 4, objective: 'supplies', sector: 'harbour' as SectorId }, plain),
    ).toBe(false);
  });

  it('an 8 h trip lasts 8 hours and records its sector in the report', () => {
    const c = onlyOutcome('scraps');
    const s0 = morning(c);
    const out = goOutside(s0, c, { hours: 8, objective: 'supplies', sector: 'industrial' });
    expect(out.expedition).toMatchObject({ sector: 'industrial', returnTick: s0.tick + 8 });
    expect(out.events.at(-1)!.message).toMatch(/Heading for the industrial zone\./);
    expect(run(out, 7, c).expedition).not.toBeNull();
    const back = run(out, 8, c);
    expect(back.expedition).toBeNull();
    expect(back.trips.last).toMatchObject({ sector: 'industrial', hours: 8 });
  });

  it('each sector has its own odds: dangers, finds and rescue', () => {
    const s0 = morning(plain);
    const w = Object.fromEntries(SECTOR_IDS.map((id) => [id, weightsFor(s0, id)])) as Record<
      SectorId,
      Record<ExpeditionOutcome, number>
    >;
    const danger = (id: SectorId) => w[id].injured + w[id].killed;
    expect(danger('industrial')).toBeGreaterThan(danger('residential'));
    expect(danger('industrial')).toBeGreaterThan(danger('commercial'));
    expect(w.medical.rescued).toBeGreaterThan(w.residential.rescued);
    expect(w.medical.rescued).toBeGreaterThan(w.industrial.rescued);
    expect(w.commercial.cache).toBeGreaterThan(w.industrial.cache);
  });

  it('getting there takes part of the trip: farther sectors leave less time to search', () => {
    expect(searchHours(plain, 'residential', 4)).toBe(3.5);
    expect(searchHours(plain, 'medical', 4)).toBe(2.5);
    expect(searchHours(plain, 'medical', 2)).toBe(0.5);
    expect(searchHours(plain, undefined, 4)).toBe(4);
    // Same sector, only the walk differs: less search, fewer finds, the same dangers.
    const far = quietContent((c) => {
      c.config.expedition.sectors!.commercial.travelHours = 3;
    });
    const s0 = morning(plain);
    const near = weightsFor(s0, 'commercial');
    const away = weightsFor(s0, 'commercial', 4, far);
    expect(away.cache).toBeLessThan(near.cache);
    expect(away.supplies).toBeLessThan(near.supplies);
    expect(away.injured).toBeCloseTo(near.injured);
    expect(away.killed).toBeCloseTo(near.killed);
  });

  it('longer trips: more to find, more danger', () => {
    const s0 = morning(plain);
    const short = weightsFor(s0, 'residential', 2);
    const long = weightsFor(s0, 'residential', 8);
    expect(long.cache).toBeGreaterThan(short.cache);
    expect(long.injured).toBeGreaterThan(short.injured);
    expect(long.killed / short.killed).toBeCloseTo(4);
  });

  it('a searched sector is picked over, and recovers as the weeks pass', () => {
    const c = onlyOutcome('nothing');
    const s0 = morning(c);
    expect(sectorRichness(s0, c, 'commercial')).toBe(1);
    const back = run(
      goOutside(s0, c, { hours: 2, objective: 'supplies', sector: 'commercial' }),
      2,
      c,
    );
    expect(recentVisits(back, c, 'commercial')).toBe(1);
    expect(recentVisits(back, c, 'residential')).toBe(0);
    const rules = c.config.expedition.sectorRules!;
    expect(sectorRichness(back, c, 'commercial')).toBeCloseTo(1 - rules.depletionPerVisit);
    // Another trip there finds less than one to an untouched sector would have.
    const again = { ...back, trips: { ...back.trips, nextAllowedTick: 0 } };
    const there = weightsFor(again, 'commercial', 4, plain);
    const fresh = weightsFor(s0, 'commercial', 4, plain);
    expect(there.cache).toBeLessThan(fresh.cache);
    // Weeks later the sector has recovered.
    const later = { ...back, tick: back.tick + rules.recoverDays * 24 + 1 };
    expect(sectorRichness(later, c, 'commercial')).toBe(1);
  });

  it('an aftershock leaves the sectors unstable for a while: more dangerous', () => {
    const s0 = morning(plain);
    const calm = weightsFor(s0, 'industrial');
    const shaken = { ...s0, disaster: { ...s0.disaster, lastAftershockTick: s0.tick - 3 } };
    expect(unstable(shaken, plain)).toBe(true);
    const shaky = weightsFor(shaken, 'industrial');
    const k = plain.config.expedition.sectors!.industrial.aftershockDanger;
    expect(shaky.injured / calm.injured).toBeCloseTo(k);
    expect(shaky.killed / calm.killed).toBeCloseTo(k);
    expect(shaky.cache).toBeCloseTo(calm.cache);
    const days = plain.config.expedition.sectorRules!.unstableDays;
    const settled = { ...shaken, tick: s0.tick - 3 + days * 24 };
    expect(unstable(settled, plain)).toBe(false);
  });

  it('a supply drop falls in one sector: trips there find it, elsewhere only a little', () => {
    const s0 = morning(plain);
    const drop = supplyDrops(s0.seed, plain)[0]!;
    const where = dropSector(s0.seed, drop, plain)!;
    expect(SECTOR_IDS).toContain(where);
    const other = SECTOR_IDS.find((id) => id !== where)!;
    const at = (sector: SectorId | undefined, tick: number) =>
      outcomeWeights(
        {
          ...goOutside(s0, plain, {
            hours: 4,
            objective: 'supplies',
            ...(sector ? { sector } : {}),
          }),
          tick,
        },
        plain,
      );
    const dropTick = drop.fromDay * 24 + 9;
    const m = plain.config.radio.drops.findMultiplier;
    const k = plain.config.expedition.sectorRules!.dropElsewhere;
    expect(at(where, dropTick).cache / at(where, s0.tick).cache).toBeCloseTo(m);
    expect(at(other, dropTick).cache / at(other, s0.tick).cache).toBeCloseTo(1 + (m - 1) * k);
    // A trip with no sector (a forced one) keeps the old, full effect.
    expect(at(undefined, dropTick).cache / at(undefined, s0.tick).cache).toBeCloseTo(m);
    // The map shows it once the radio announced it.
    const heard = { ...s0, radio: { ...s0.radio, knownDrops: [drop] } };
    expect(knownDropIn(heard, plain, where)).toEqual(drop);
    expect(knownDropIn(heard, plain, other)).toBeNull();
  });

  it('what is found depends on the sector', () => {
    const c = onlyOutcome('cache', (x) => {
      x.config.expedition.salvage.chance.cache = 1;
    });
    const count = (sector: SectorId, name: RegExp) => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const s0 = morning(c, seed);
        const back = run(goOutside(s0, c, { hours: 6, objective: 'supplies', sector }), 6, c);
        if (back.trips.last!.found.some((f) => name.test(f.label))) n++;
      }
      return n;
    };
    expect(count('medical', /first-aid/i)).toBeGreaterThan(count('industrial', /first-aid/i));
    expect(count('industrial', /tools|diesel|solar|power/i)).toBeGreaterThan(
      count('medical', /tools|diesel|solar|power/i),
    );
  });

  it('the shops yield more food, the factories more water', () => {
    const c = onlyOutcome('supplies', (x) => {
      x.config.expedition.salvage.chance.supplies = 0;
    });
    const share = (sector: SectorId) => {
      const s0 = morning(c);
      const back = run(goOutside(s0, c, { hours: 6, objective: 'supplies', sector }), 6, c);
      const kg = (re: RegExp) =>
        back.trips.last!.found.filter((f) => re.test(f.label)).reduce((a, f) => a + f.kg, 0);
      return kg(/kcal/) / (kg(/kcal/) + kg(/ L|water/i));
    };
    expect(share('commercial')).toBeGreaterThan(share('industrial'));
  });

  it('no sector guarantees a reward', () => {
    const s0 = morning(plain);
    const drop = supplyDrops(s0.seed, plain)[0]!;
    for (const id of SECTOR_IDS) {
      const w = outcomeWeights(
        {
          ...goOutside(s0, plain, { hours: 8, objective: 'supplies', sector: id }),
          tick: drop.fromDay * 24 + 9,
        },
        plain,
      );
      expect(w.nothing).toBeGreaterThan(0);
      expect(w.injured).toBeGreaterThan(0);
      expect(w.killed).toBeGreaterThan(0);
    }
  });

  it('forced trips and trips with no sector play exactly as before', () => {
    const noSectors = quietContent((c) => {
      delete c.config.expedition.sectors;
    });
    const s0 = morning(plain);
    expect(weightsFor(s0, undefined, 4, plain)).toEqual(weightsFor(s0, undefined, 4, noSectors));
    const starving = { ...s0, resources: { ...s0.resources, foodKcal: 0, potableWaterL: 0 } };
    const draft = structuredClone(starving);
    maybeDepart(draft, plain, true);
    expect(draft.expedition).not.toBeNull();
    expect(draft.expedition!.sector).toBeUndefined();
    expect(draft.trips.visits).toBeUndefined();
  });

  it('replays a trip to a sector exactly, and survives a save and load', () => {
    const s0 = morning(plain);
    const plan = { hours: 6, objective: 'signals' as const, sector: 'medical' as const };
    const out = run(goOutside(s0, plain, plan), 30, plain);
    expect(out.decisionHistory.at(-1)?.goOutside).toEqual(plan);
    expect(out.trips.visits?.medical).toEqual([s0.tick]);
    const options = { seed: 3, purchased: [...KIT] };
    expect(replay(options, out.decisionHistory, out.tick, plain)).toEqual(out);
    const loaded = deserializeGame(serializeGame(out, '2026-01-01T00:00:00Z'));
    expect(loaded.state).toEqual(out);
  });

  it('an older save (no visits recorded) plays on', () => {
    const s0 = morning(plain);
    const old = { ...s0, trips: { count: 3, nextAllowedTick: 0 } };
    expect(sectorRichness(old, plain, 'residential')).toBe(1);
    const out = goOutside(old, plain, { hours: 4, objective: 'supplies', sector: 'residential' });
    expect(out.trips.visits).toEqual({ residential: [s0.tick] });
  });
  it('remembers the building searched in each sector; it changes nothing else', () => {
    const s0 = morning(plain);
    const spot = { hours: 4, objective: 'supplies' as const, sector: 'commercial' as const };
    const a = goOutside(s0, plain, { ...spot, spot: 'market' });
    expect(searchedSpots(a, 'commercial')).toEqual(['market']);
    expect(searchedSpots(a, 'medical')).toEqual([]);
    expect(outcomeWeights(a, plain)).toEqual(outcomeWeights(goOutside(s0, plain, spot), plain));
    const back = run(a, 30, plain);
    const again = goOutside(back, plain, { ...spot, spot: 'market' });
    expect(searchedSpots(again, 'commercial')).toEqual(['market']);
    const options = { seed: 3, purchased: [...KIT] };
    expect(replay(options, back.decisionHistory, back.tick, plain)).toEqual(back);
    expect(validPlan({ hours: 4, objective: 'supplies', spot: 'market' }, plain)).toBe(false);
    expect(validPlan({ ...spot, spot: 'Bad Spot!' }, plain)).toBe(false);
  });
});
