import { describe, expect, it } from 'vitest';
import { GameStore } from '../app/game/GameStore.ts';
import { createMemoryStore } from '../app/persistence/documentStore.ts';
import { SessionSaves } from '../app/persistence/gameSaves.ts';
import { PlayerRepository } from '../app/persistence/PlayerRepository.ts';
import { mapPack } from '../components/trip/mapPacks.ts';
import { shelterPack } from '../components/shelter/packs/index.ts';
import { lockdownDays } from '../engine/lockdown.ts';
import { onSale, summarizeSelection, toggleItem } from '../engine/PreparationEngine.ts';
import type { SimulationContent } from '../types/simulation.types.ts';
import { defaultContent, mergeSettings } from './content.ts';

/** A second disaster made from the first: same rules, a shorter lockdown and a smaller catalogue. */
function flood(): SimulationContent {
  const sale = defaultContent.catalog.filter((d) => onSale(d, defaultContent)).map((d) => d.id);
  const patch = { expedition: { lockdownFraction: 0.1 } };
  return {
    ...defaultContent,
    scenario: {
      ...defaultContent.scenario,
      id: 'flood',
      config: patch,
      equipment: sale.slice(1),
    },
    config: mergeSettings(defaultContent.config, patch),
  };
}

describe('Settings per scenario', () => {
  it('lays a patch over the global settings, key by key', () => {
    const base = { a: 1, b: { c: 2, d: [1, 2] }, e: 'x' };
    expect(mergeSettings(base, { b: { c: 5 } })).toEqual({ a: 1, b: { c: 5, d: [1, 2] }, e: 'x' });
    expect(mergeSettings(base, { b: { d: [9] } }).b.d).toEqual([9]);
    expect(mergeSettings(base, undefined)).toBe(base);
    // The base is not changed.
    expect(base.b.c).toBe(2);
  });

  it("uses the scenario's own settings", () => {
    const f = flood();
    expect(f.config.expedition.lockdownFraction).toBe(0.1);
    expect(f.config.expedition.sectors).toEqual(defaultContent.config.expedition.sectors);
    expect(lockdownDays(f)).toBeLessThan(lockdownDays(defaultContent));
  });
});

describe('Catalogue per scenario', () => {
  it('sells only what the scenario lists, and never what every shelter has', () => {
    const f = flood();
    const left = defaultContent.catalog.find((d) => onSale(d, defaultContent))!;
    expect(onSale(left, f)).toBe(false);
    expect(toggleItem(left.id, [], f)).toEqual([]);
    expect(summarizeSelection([left.id], f).errors.length).toBeGreaterThan(0);
    for (const d of defaultContent.catalog.filter((x) => x.included))
      expect(onSale(d, f)).toBe(false);
  });
});

describe('Game store with several scenarios', () => {
  it("plays each game with its scenario's content", async () => {
    const f = flood();
    const pick = (id: string) => (id === 'flood' ? f : defaultContent);
    const store = new GameStore(pick, new SessionSaves(new PlayerRepository(createMemoryStore())));
    await store.init();
    expect(store.contentOf('flood')).toBe(f);
    expect(store.contentOf('earthquake')).toBe(defaultContent);
    store.startNewGame(7, [], 'female', 'flood');
    expect(store.getSnapshot().game?.scenarioId).toBe('flood');
  });
});

describe('Pictures per scenario', () => {
  it('falls back to the earthquake shelter and map until a scenario has its own', () => {
    expect(shelterPack('flood')).toBe(shelterPack('earthquake'));
    expect(mapPack('flood')).toBe(mapPack('earthquake'));
    expect(shelterPack('earthquake').layers.base.src).toBeTruthy();
  });
});
