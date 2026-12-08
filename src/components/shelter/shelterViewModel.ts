import { clockView, installedEquipment, projectShelter, resourceView } from '@/engine';
import type { EquipmentId } from '@/types/shelter.types';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';

/** Everything the shelter illustration needs, as plain values (no game rules). */

export type ItemStatus = 'absent' | 'ok' | 'worn' | 'failed';
export type OccupantCondition = 'good' | 'poor' | 'critical';

export interface ShelterViewModel {
  mode: 'preview' | 'live';
  hourOfDay: number;
  items: Record<EquipmentId, ItemStatus>;
  /** Fill levels, 0–1. */
  levels: { rawWater: number; potable: number; food: number; battery: number; medical: number };
  temperatureC: number;
  airQuality: number;
  humidity: number;
  structural: number;
  leaking: boolean;
  generatorRunning: boolean;
  ventilating: boolean;
  powered: boolean;
  solarOutput: number;
  occupant: { asleep: boolean; alive: boolean; condition: OccupantCondition };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function emptyItems(): Record<EquipmentId, ItemStatus> {
  return {
    solarPanels: 'absent',
    batteryStorage: 'absent',
    waterTank: 'absent',
    waterFiltration: 'absent',
    ventilation: 'absent',
    thermalInsulation: 'absent',
    backupGenerator: 'absent',
    structuralReinforcement: 'absent',
    medicalSupplies: 'absent',
  };
}

export function liveShelterModel(
  game: SimulationState,
  content: SimulationContent,
): ShelterViewModel {
  const items = emptyItems();
  for (const { definition, status } of installedEquipment(game, content)) {
    items[definition.id] = status === 'operational' ? 'ok' : status;
  }
  if (game.shelter.equipment.medicalSupplies.installed) items.medicalSupplies = 'ok';
  const r = resourceView(game, content);
  const h = game.human;
  const sh = game.shelter;
  const condition: OccupantCondition = h.health < 25 ? 'critical' : h.health < 55 ? 'poor' : 'good';
  return {
    mode: 'live',
    hourOfDay: clockView(game, content).hourOfDay,
    items,
    levels: {
      rawWater: clamp01(r.rawWaterL / Math.max(1, r.rawCapacityL)),
      potable: clamp01(r.potableWaterL / Math.max(1, r.potableCapacityL)),
      food: clamp01(r.foodKcal / content.scenario.baseShelter.foodKcal),
      battery: clamp01(r.batteryPercent / 100),
      medical: clamp01(r.medicalUnits / 12),
    },
    temperatureC: sh.temperatureC,
    airQuality: sh.airQuality,
    humidity: sh.humidity,
    structural: sh.structural,
    leaking: sh.leakRateLph > 0,
    generatorRunning: sh.generatorRunning,
    ventilating:
      sh.power.loads.ventilation > 0 &&
      game.decisions.ventilation !== 'off' &&
      items.ventilation === 'ok',
    powered: sh.power.loads.essentials >= 1,
    solarOutput: sh.power.solarW,
    occupant: { asleep: h.asleep, alive: h.alive, condition },
  };
}

export function previewShelterModel(
  purchased: readonly EquipmentId[],
  content: SimulationContent,
): ShelterViewModel {
  const items = emptyItems();
  for (const id of purchased) items[id] = 'ok';
  const projection = projectShelter(purchased, content);
  const base = content.scenario.baseShelter;
  return {
    mode: 'preview',
    hourOfDay: 12,
    items,
    levels: {
      rawWater: clamp01(projection.storedWaterL / Math.max(1, projection.storedWaterL)),
      potable: clamp01(base.potableWaterL / base.potableCapacityL),
      food: 1,
      battery: base.batteryChargeFraction,
      medical: clamp01(projection.medicalUnits / 12),
    },
    temperatureC: base.temperatureC,
    airQuality: base.airQuality,
    humidity: base.humidity,
    structural: 100,
    leaking: false,
    generatorRunning: false,
    ventilating: purchased.includes('ventilation'),
    powered: true,
    solarOutput: purchased.includes('solarPanels') ? 1 : 0,
    occupant: { asleep: false, alive: true, condition: 'good' },
  };
}
