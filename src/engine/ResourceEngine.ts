import type { EquipmentState, SalvageState } from '../types/shelter.types.ts';
import type { ResourceCapacities, ResourceState } from '../types/resource.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { clamp, clamp01 } from './math.ts';
import { efficiency, equipmentDefinition, isOperational } from './equipment.ts';

/**
 * Resource bookkeeping: capacities, withdrawals and transfers.
 * Every function keeps resources within [0, capacity]; shortages surface as reduced intake,
 * never as negative stock.
 */

export type ResourceKey = keyof ResourceState;

/** Battery capacity factor for a given condition (capacity fades as condition drops). */
export function batteryCapacityFactor(condition: number, content: SimulationContent): number {
  const min = content.config.shelter.power.batteryMinCapacityFraction;
  return min + (1 - min) * clamp01(condition / 100);
}

export function getCapacities(
  equipment: Record<string, EquipmentState>,
  content: SimulationContent,
  salvage?: SalvageState,
): ResourceCapacities {
  const base = content.scenario.baseShelter;
  const battery = equipment.batteryStorage;

  let potableWaterL = base.potableCapacityL;
  if (equipment.rainCollector?.installed)
    potableWaterL += equipmentDefinition('rainCollector', content).params.cisternL ?? 0;

  let batteryWh = base.batteryCapacityWh;
  if (battery && isOperational(battery)) {
    const nominal = equipmentDefinition('batteryStorage', content).params.capacityWh ?? 0;
    batteryWh += nominal * batteryCapacityFactor(battery.condition, content);
  }

  batteryWh += salvage?.batteryWh ?? 0;

  return { potableWaterL, batteryWh };
}

/** Removes up to `amount` of a resource. Returns the amount actually taken. */
export function withdraw(resources: ResourceState, key: ResourceKey, amount: number): number {
  if (amount <= 0) return 0;
  const taken = Math.min(resources[key], amount);
  resources[key] -= taken;
  return taken;
}

/** Adds up to `amount`, limited by `capacity`. Returns the amount actually stored. */
export function deposit(
  resources: ResourceState,
  key: ResourceKey,
  amount: number,
  capacity: number,
): number {
  if (amount <= 0) return 0;
  const room = Math.max(0, capacity - resources[key]);
  const stored = Math.min(room, amount);
  resources[key] += stored;
  return stored;
}

/** Forces every resource into [0, capacity] (e.g. after battery capacity fades). */
export function clampResources(draft: SimulationState, content: SimulationContent): void {
  const caps = getCapacities(draft.shelter.equipment, content, draft.shelter.salvage);
  const r = draft.resources;
  r.foodKcal = Math.max(0, r.foodKcal);
  r.potableWaterL = clamp(r.potableWaterL, 0, caps.potableWaterL);
  r.batteryWh = clamp(r.batteryWh, 0, caps.batteryWh);
  r.medicalUnits = Math.max(0, Math.round(r.medicalUnits));
  r.fuelL = Math.max(0, r.fuelL);
}

export function drinkWater(resources: ResourceState, liters: number): number {
  return withdraw(resources, 'potableWaterL', liters);
}

export function eatFood(resources: ResourceState, kcal: number): number {
  return withdraw(resources, 'foodKcal', kcal);
}

/** Uses one medical unit if available. */
export function consumeMedicalUnit(resources: ResourceState): boolean {
  return withdraw(resources, 'medicalUnits', 1) === 1;
}

/**
 * Rain collection for one hour. Rain falls on days with little sunshine; heavier on darker days.
 * Returns litres collected.
 */
export function collectRain(draft: SimulationState, content: SimulationContent): number {
  const collector = draft.shelter.equipment.rainCollector;
  if (!collector || !isOperational(collector)) return 0;
  const def = equipmentDefinition('rainCollector', content);
  const threshold = def.params.rainBelowSunlight ?? 0;
  const sun = draft.weather.sunlight;
  if (threshold <= 0 || sun >= threshold) return 0;
  const intensity = (threshold - sun) / threshold;
  const liters =
    ((def.params.litersPerStormDay ?? 0) / 24) * intensity * efficiency(collector, content);
  const caps = getCapacities(draft.shelter.equipment, content, draft.shelter.salvage);
  const stored = deposit(draft.resources, 'potableWaterL', liters, caps.potableWaterL);
  collector.condition = Math.max(0, collector.condition - stored * def.degradation.wearPerUse);
  return stored;
}
