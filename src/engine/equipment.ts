import type { EquipmentDefinition, EquipmentId, EquipmentState } from '../types/shelter.types.ts';
import type { SimulationContent } from '../types/simulation.types.ts';
import { clamp01 } from './math.ts';

/** Every equipment id, in catalogue display order. */
export const EQUIPMENT_IDS: readonly EquipmentId[] = [
  'solarPanels',
  'batteryStorage',
  'rainCollector',
  'ventilation',
  'backupGenerator',
  'medicalSupplies',
  'radio',
  'foodLittle',
  'foodMedium',
  'foodLots',
  'waterLittle',
  'waterMedium',
  'waterLots',
];

/** Sum of a parameter over the purchased items that define it (e.g. kcal from a food pack). */
export function purchasedParam(
  purchased: readonly EquipmentId[],
  key: string,
  content: SimulationContent,
): number {
  return purchased.reduce(
    (sum, id) => sum + (equipmentDefinition(id, content).params[key] ?? 0),
    0,
  );
}

export function isEquipmentId(value: string): value is EquipmentId {
  return (EQUIPMENT_IDS as readonly string[]).includes(value);
}

export function equipmentDefinition(
  id: EquipmentId,
  content: SimulationContent,
): EquipmentDefinition {
  const def = content.catalog.find((item) => item.id === id);
  if (!def) throw new Error(`Equipment "${id}" is missing from the catalogue`);
  return def;
}

/** Installed, not failed and not worn to zero. */
export function isOperational(eq: EquipmentState | undefined): boolean {
  return !!eq && eq.installed && !eq.failed && eq.condition > 0;
}

/** Output multiplier from condition: minEfficiency at 0, 1 at 100. 0 if not operational. */
export function efficiency(eq: EquipmentState | undefined, content: SimulationContent): number {
  if (!eq || !isOperational(eq)) return 0;
  const min = content.config.shelter.equipment.minEfficiency;
  return min + (1 - min) * clamp01(eq.condition / 100);
}

export function createEquipmentState(
  purchased: readonly EquipmentId[],
): Record<EquipmentId, EquipmentState> {
  const entries = EQUIPMENT_IDS.map((id): [EquipmentId, EquipmentState] => {
    const installed = purchased.includes(id);
    return [
      id,
      { id, installed, condition: installed ? 100 : 0, failed: false, hoursSinceMaintenance: 0 },
    ];
  });
  return Object.fromEntries(entries) as Record<EquipmentId, EquipmentState>;
}
