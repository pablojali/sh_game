/** Consumable and stored resources. Never negative. */
export interface ResourceState {
  /** Food stock in kilocalories. */
  foodKcal: number;
  /** Treated, safe drinking water in litres. */
  potableWaterL: number;
  /** Untreated stored water in litres (needs filtration to be safe). */
  rawWaterL: number;
  /** Electrical energy stored in batteries, Wh. */
  batteryWh: number;
  /** Medical treatment units (one unit ≈ one course of treatment). */
  medicalUnits: number;
  /** Generator fuel in litres. */
  fuelL: number;
}

/** Capacities derived from the installed equipment and its condition. */
export interface ResourceCapacities {
  rawWaterL: number;
  potableWaterL: number;
  batteryWh: number;
}
