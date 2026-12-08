import type { EquipmentId } from '@/types/shelter.types';
import type { IconName } from './Icon';

/** Presentation mapping: which icon represents each catalogue item. */
export const EQUIPMENT_ICON: Record<EquipmentId, IconName> = {
  solarPanels: 'solar',
  batteryStorage: 'battery',
  waterTank: 'tank',
  waterFiltration: 'filter',
  ventilation: 'fan',
  thermalInsulation: 'insulation',
  backupGenerator: 'generator',
  structuralReinforcement: 'reinforcement',
  medicalSupplies: 'medical',
};
