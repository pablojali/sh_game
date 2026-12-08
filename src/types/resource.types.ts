/** Consumable and stored resources. Never negative. */
export interface ResourceState {
  /** Food stock in kilocalories. */
  foodKcal: number;
  /** Drinking water in litres (all stored water is safe to drink). */
  potableWaterL: number;
  /** Electrical energy stored in batteries, Wh. */
  batteryWh: number;
  /** Medical treatment units (one unit ≈ one course of treatment). */
  medicalUnits: number;
  /** Generator fuel in litres. */
  fuelL: number;
}

/** Capacities derived from the installed equipment and its condition. */
export interface ResourceCapacities {
  potableWaterL: number;
  batteryWh: number;
}
