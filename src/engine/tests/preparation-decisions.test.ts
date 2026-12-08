import { describe, expect, it } from 'vitest';
import { canAfford, projectShelter, summarizeSelection, toggleItem } from '../PreparationEngine.ts';
import { advance, createGame, setDecisions } from '../SimulationEngine.ts';
import { validateContent } from '../validateContent.ts';
import { defaultContent, FULL_KIT, newGame, quietContent } from './helpers.ts';

const content = defaultContent;
const budget = content.scenario.defaultBudget;

describe('Shelter preparation', () => {
  it('uses the configured default budget', () => {
    expect(budget).toBe(20000);
    const summary = summarizeSelection([], content);
    expect(summary).toMatchObject({ budget: 20000, spent: 0, remaining: 20000, valid: true });
  });

  it('adds up prices from the catalogue', () => {
    const summary = summarizeSelection(['solarPanels', 'rainCollector'], content);
    const price = (id: string) => content.catalog.find((c) => c.id === id)!.price;
    expect(summary.spent).toBe(price('solarPanels') + price('rainCollector'));
  });

  it('refuses purchases beyond the budget', () => {
    let selection = toggleItem('solarPanels', [], content);
    selection = toggleItem('batteryStorage', selection, content);
    selection = toggleItem('foodLots', selection, content);
    selection = toggleItem('ventilation', selection, content);
    const before = summarizeSelection(selection, content);
    expect(before.valid).toBe(true);
    const tooMuch = content.catalog.find(
      (c) => c.price > before.remaining && !selection.includes(c.id),
    )!;
    expect(canAfford(tooMuch.id, selection, content)).toBe(false);
    expect(toggleItem(tooMuch.id, selection, content)).toEqual(selection);
  });

  it('cannot start a game over budget or with duplicates', () => {
    const everything = content.catalog.map((c) => c.id);
    expect(summarizeSelection(everything, content).valid).toBe(false);
    expect(() => createGame({ seed: 1, purchased: everything }, content)).toThrow(/budget/);
    expect(() =>
      createGame({ seed: 1, purchased: ['rainCollector', 'rainCollector'] }, content),
    ).toThrow();
    expect(() => createGame({ seed: 1, purchased: ['foodLittle', 'foodLots'] }, content)).toThrow();
  });

  it('keeps only one food and one water option', () => {
    let selection = toggleItem('foodLittle', [], content);
    selection = toggleItem('waterMedium', selection, content);
    selection = toggleItem('foodLots', selection, content);
    expect(selection).toEqual(['foodLots', 'waterMedium']);
    // Switching option is affordable when only the difference fits the budget.
    expect(canAfford('foodLots', ['foodMedium'], content, 6000)).toBe(true);
  });

  it('applies purchases to the starting shelter', () => {
    const s = createGame({ seed: 1, purchased: FULL_KIT }, quietContent());
    const projection = projectShelter(FULL_KIT, content);
    expect(s.setup.spent).toBe(summarizeSelection(FULL_KIT, content).spent);
    expect(s.shelter.equipment.rainCollector.installed).toBe(true);
    expect(s.shelter.equipment.backupGenerator.installed).toBe(false);
    expect(s.resources.potableWaterL).toBe(projection.drinkingWaterL);
    expect(s.resources.foodKcal).toBe(projection.foodKcal);
    expect(s.resources.medicalUnits).toBe(projection.medicalUnits);
  });

  it('validates the shipped content', () => {
    expect(() => validateContent(content)).not.toThrow();
    const broken = structuredClone(content);
    broken.catalog[0]!.price = -1;
    expect(() => validateContent(broken)).toThrow(/price/);
  });
});

describe('Player decisions', () => {
  it('ignores invalid values', () => {
    const s = newGame(FULL_KIT, {}, content);
    const next = setDecisions(
      s,
      { foodRation: 0.33, heating: 'volcano' as never, maintenanceTarget: 'backupGenerator' },
      content,
    );
    expect(next.decisions.foodRation).toBe(s.decisions.foodRation);
    expect(next.decisions.heating).toBe(s.decisions.heating);
    // Not installed, so it cannot be maintained.
    expect(next.decisions.maintenanceTarget).toBe(s.decisions.maintenanceTarget);
  });

  it('applies new decisions from the very next hour', () => {
    const quiet = quietContent();
    let s = newGame(['batteryStorage'], { heating: 'off' }, quiet);
    s = advance(s, 3, quiet).state;
    s = setDecisions(s, { heating: 'high' }, quiet);
    const next = advance(s, 1, quiet).state;
    expect(next.shelter.power.demandW).toBeGreaterThanOrEqual(
      quiet.config.shelter.thermal.heaterW.high,
    );
  });

  it('records decisions with their tick for replay', () => {
    let s = newGame(FULL_KIT, {}, content);
    s = advance(s, 30, content).state;
    s = setDecisions(s, { activity: 'rest' }, content);
    expect(s.decisionHistory.at(-1)).toMatchObject({ tick: 30, decisions: { activity: 'rest' } });
  });
});
