import type { EquipmentId } from '@/types/shelter.types';
import type { IconName } from './Icon';

/** Presentation mapping: which icon represents each catalogue item. */
export const EQUIPMENT_ICON: Record<EquipmentId, IconName> = {
  solarPanels: 'solar',
  batteryStorage: 'battery',
  rainCollector: 'rain',
  ventilation: 'fan',
  backupGenerator: 'generator',
  medicalSupplies: 'medical',
  radio: 'radio',
  foodLittle: 'food',
  foodMedium: 'food',
  foodLots: 'food',
  waterLittle: 'water',
  waterMedium: 'water',
  waterLots: 'water',
};
