import type { EquipmentDefinition, EquipmentId } from '../types/shelter.types.ts';
import type { SimulationContent } from '../types/simulation.types.ts';
import { EQUIPMENT_IDS, equipmentDefinition, purchasedParam } from './equipment.ts';

/** Shelter preparation: budget rules for the pre-disaster purchase phase. */

export interface SelectionSummary {
  budget: number;
  spent: number;
  remaining: number;
  items: EquipmentDefinition[];
  valid: boolean;
  errors: string[];
}

export function summarizeSelection(
  purchased: readonly EquipmentId[],
  content: SimulationContent,
  budget = content.scenario.defaultBudget,
): SelectionSummary {
  const errors: string[] = [];
  const unique = new Set<EquipmentId>();
  const items: EquipmentDefinition[] = [];
  for (const id of purchased) {
    if (!EQUIPMENT_IDS.includes(id)) {
      errors.push(`Unknown item "${id}".`);
      continue;
    }
    if (unique.has(id)) {
      errors.push(`"${id}" was selected more than once.`);
      continue;
    }
    unique.add(id);
    const def = equipmentDefinition(id, content);
    if (!def.included && !onSale(def, content)) {
      errors.push(`"${id}" is not on sale in this scenario.`);
      continue;
    }
    if (def.group && items.some((item) => item.group === def.group)) {
      errors.push(`Only one "${def.group}" option can be chosen.`);
      continue;
    }
    items.push(def);
  }
  const spent = items.reduce((sum, item) => sum + item.price, 0);
  if (spent > budget) errors.push('The selection exceeds the available budget.');
  return { budget, spent, remaining: budget - spent, items, valid: errors.length === 0, errors };
}

/** Whether the scenario sells this item (not the ones every shelter has, nor those it leaves out). */
export function onSale(def: EquipmentDefinition, content: SimulationContent): boolean {
  const list = content.scenario.equipment;
  return !def.included && (!list || list.includes(def.id));
}

/** The selection plus what every shelter has (the catalogue items marked included). */
export function withIncluded(
  purchased: readonly EquipmentId[],
  content: SimulationContent,
): EquipmentId[] {
  const missing = content.catalog
    .filter((d) => d.included && !purchased.includes(d.id))
    .map((d) => d.id);
  return [...purchased, ...missing];
}

/** The selection without the items that `id` would replace (same exclusive group). */
function withoutRivals(
  id: EquipmentId,
  purchased: readonly EquipmentId[],
  content: SimulationContent,
): EquipmentId[] {
  const group = equipmentDefinition(id, content).group;
  if (!group) return [...purchased];
  return purchased.filter((item) => equipmentDefinition(item, content).group !== group);
}

export function canAfford(
  id: EquipmentId,
  purchased: readonly EquipmentId[],
  content: SimulationContent,
  budget = content.scenario.defaultBudget,
): boolean {
  if (purchased.includes(id)) return true;
  return (
    summarizeSelection(withoutRivals(id, purchased, content), content, budget).remaining >=
    equipmentDefinition(id, content).price
  );
}

/**
 * Adds or removes an item. Adding an item from an exclusive group replaces the other option of that
 * group. Adding is refused (selection unchanged) when it would exceed the budget.
 */
export function toggleItem(
  id: EquipmentId,
  purchased: readonly EquipmentId[],
  content: SimulationContent,
  budget = content.scenario.defaultBudget,
): EquipmentId[] {
  // Not on sale: every shelter has it, or this scenario does not sell it.
  if (!onSale(equipmentDefinition(id, content), content)) return [...purchased];
  if (purchased.includes(id)) return purchased.filter((item) => item !== id);
  if (!canAfford(id, purchased, content, budget)) return [...purchased];
  const kept = withoutRivals(id, purchased, content);
  // Keep catalogue order so the configuration (and thus the game) is canonical.
  return EQUIPMENT_IDS.filter((item) => item === id || kept.includes(item));
}

/** Headline figures of a shelter configuration, for the preparation summary. */
export interface ShelterProjection {
  batteryWh: number;
  drinkingWaterL: number;
  /** Litres a day the rain collector adds on a stormy day (0 without one). */
  rainStormLPerDay: number;
  solarPeakW: number;
  generatorW: number;
  fuelL: number;
  medicalUnits: number;
  foodKcal: number;
}

export function projectShelter(
  purchased: readonly EquipmentId[],
  content: SimulationContent,
): ShelterProjection {
  const base = content.scenario.baseShelter;
  const has = (id: EquipmentId) => purchased.includes(id);
  const p = (id: EquipmentId, key: string) =>
    has(id) ? (equipmentDefinition(id, content).params[key] ?? 0) : 0;
  return {
    batteryWh: base.batteryCapacityWh + p('batteryStorage', 'capacityWh'),
    drinkingWaterL: base.potableWaterL + purchasedParam(purchased, 'liters', content),
    rainStormLPerDay: p('rainCollector', 'litersPerStormDay'),
    solarPeakW: p('solarPanels', 'peakW'),
    generatorW: p('backupGenerator', 'outputW'),
    fuelL: base.fuelL + p('backupGenerator', 'includedFuelL'),
    medicalUnits: base.medicalUnits + p('medicalSupplies', 'units'),
    foodKcal: base.foodKcal + purchasedParam(purchased, 'kcal', content),
  };
}
