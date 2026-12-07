import type { EquipmentState } from '../types/shelter.types.ts';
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
): ResourceCapacities {
  const base = content.scenario.baseShelter;
  const tank = equipment.waterTank;
  const battery = equipment.batteryStorage;

  let rawWaterL = base.rawCapacityL;
  if (tank?.installed) rawWaterL += equipmentDefinition('waterTank', content).params.capacityL ?? 0;

  let batteryWh = base.batteryCapacityWh;
  if (battery && isOperational(battery)) {
    const nominal = equipmentDefinition('batteryStorage', content).params.capacityWh ?? 0;
    batteryWh += nominal * batteryCapacityFactor(battery.condition, content);
  }

  return { rawWaterL, potableWaterL: base.potableCapacityL, batteryWh };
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
  const caps = getCapacities(draft.shelter.equipment, content);
  const r = draft.resources;
  r.foodKcal = Math.max(0, r.foodKcal);
  r.potableWaterL = clamp(r.potableWaterL, 0, caps.potableWaterL);
  r.rawWaterL = clamp(r.rawWaterL, 0, caps.rawWaterL);
  r.batteryWh = clamp(r.batteryWh, 0, caps.batteryWh);
  r.medicalUnits = Math.max(0, Math.round(r.medicalUnits));
  r.fuelL = Math.max(0, r.fuelL);
}

/** Water drunk during one hour: safe water first, then untreated stored water. */
export interface WaterIntake {
  potableL: number;
  rawL: number;
}

export function drinkWater(resources: ResourceState, liters: number): WaterIntake {
  const potableL = withdraw(resources, 'potableWaterL', liters);
  const rawL = withdraw(resources, 'rawWaterL', liters - potableL);
  return { potableL, rawL };
}

export function eatFood(resources: ResourceState, kcal: number): number {
  return withdraw(resources, 'foodKcal', kcal);
}

/** Uses one medical unit if available. */
export function consumeMedicalUnit(resources: ResourceState): boolean {
  return withdraw(resources, 'medicalUnits', 1) === 1;
}

/**
 * Water treatment for one hour. Runs only when drinking water is below the buffer target.
 * Returns litres treated.
 */
export function runFiltration(
  draft: SimulationState,
  content: SimulationContent,
  powerFraction: number,
): number {
  const filter = draft.shelter.equipment.waterFiltration;
  if (!filter || !isOperational(filter) || powerFraction <= 0) return 0;
  const def = equipmentDefinition('waterFiltration', content);
  const caps = getCapacities(draft.shelter.equipment, content);
  const r = draft.resources;
  const rate = (def.params.litersPerHour ?? 0) * efficiency(filter, content) * powerFraction;
  const wanted = Math.min(rate, caps.potableWaterL - r.potableWaterL);
  const treated = withdraw(r, 'rawWaterL', wanted);
  deposit(r, 'potableWaterL', treated, caps.potableWaterL);
  filter.condition = Math.max(0, filter.condition - treated * def.degradation.wearPerUse);
  return treated;
}

/** Whether filtration wants to run this hour (used to request power before it runs). */
export function filtrationWanted(draft: SimulationState, content: SimulationContent): boolean {
  const filter = draft.shelter.equipment.waterFiltration;
  if (!filter || !isOperational(filter)) return false;
  const target = equipmentDefinition('waterFiltration', content).params.bufferTargetL ?? 0;
  return draft.resources.rawWaterL > 0 && draft.resources.potableWaterL < target;
}

/** Loses raw water through an active leak. Returns litres lost. */
export function applyLeak(draft: SimulationState): number {
  if (draft.shelter.leakRateLph <= 0) return 0;
  return withdraw(draft.resources, 'rawWaterL', draft.shelter.leakRateLph);
}
