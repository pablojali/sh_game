/** Shelter installations, equipment and indoor environment. */

export type EquipmentId =
  | 'solarPanels'
  | 'batteryStorage'
  | 'waterTank'
  | 'waterFiltration'
  | 'ventilation'
  | 'thermalInsulation'
  | 'backupGenerator'
  | 'structuralReinforcement'
  | 'medicalSupplies';

export type EquipmentKind = 'installation' | 'supply';
export type EquipmentCategory = 'power' | 'water' | 'air' | 'thermal' | 'structure' | 'medical';

export interface EquipmentDegradation {
  /** Condition points lost per hour while the equipment is in service. */
  wearPerHour: number;
  /** Extra condition points lost per unit of use (per litre, per kWh, per running hour…). */
  wearPerUse: number;
  /** Whether high humidity accelerates wear. */
  humiditySensitive: boolean;
}

export interface EquipmentDefinition {
  id: EquipmentId;
  name: string;
  description: string;
  price: number;
  kind: EquipmentKind;
  category: EquipmentCategory;
  /** Plain-language summary of what it does in the simulation. */
  effects: string[];
  /** Plain-language limitations, dependencies and maintenance needs. */
  limitations: string[];
  /** Technical parameters read by the engine (see catalog.json for units). */
  params: Record<string, number>;
  degradation: EquipmentDegradation;
  /** Multiplier for earthquake / aftershock damage (0 = immune). */
  quakeVulnerability: number;
  /** Whether the reinforced structure protects it (false for surface equipment). */
  protectedByReinforcement: boolean;
  /** Whether it can be targeted by the maintenance decision. */
  maintainable: boolean;
}

export interface EquipmentState {
  id: EquipmentId;
  installed: boolean;
  /** 0–100 operational condition. Efficiency scales with it; 0 = broken. */
  condition: number;
  /** Out of service until repaired through maintenance. */
  failed: boolean;
  hoursSinceMaintenance: number;
}

export type PowerStatus = 'normal' | 'limited' | 'outage';

/** Electrical summary of the last simulated hour (Wh over one hour = average W). */
export interface PowerSummary {
  solarW: number;
  generatorW: number;
  demandW: number;
  suppliedW: number;
  status: PowerStatus;
  /** Fraction of each load that received power last hour (0–1). */
  loads: {
    essentials: number;
    ventilation: number;
    filtration: number;
    heating: number;
  };
}

export interface ShelterState {
  temperatureC: number;
  /** Relative humidity, %. */
  humidity: number;
  /** 0–100, 100 = fresh air. */
  airQuality: number;
  /** 0–100 structural integrity. */
  structural: number;
  equipment: Record<EquipmentId, EquipmentState>;
  /** Raw water lost per hour through an active leak. 0 = no leak. */
  leakRateLph: number;
  /** Extra moisture entering through cracks (humidity points per hour). */
  seepage: number;
  generatorRunning: boolean;
  power: PowerSummary;
}
