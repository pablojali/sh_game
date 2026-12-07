import type { ScenarioDefinition } from '../types/config.types.ts';
import type { ActivityLevel } from '../types/human.types.ts';
import type { EquipmentId, PowerStatus, ShelterState } from '../types/shelter.types.ts';
import type {
  SimulationContent,
  SimulationState,
  WeatherState,
} from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import type { TimeInfo } from './TimeEngine.ts';
import { hashRandom } from './RandomGenerator.ts';
import { clamp, clamp01, clampPercent } from './math.ts';
import { efficiency, equipmentDefinition, isOperational } from './equipment.ts';
import {
  deposit,
  filtrationWanted,
  getCapacities,
  runFiltration,
  withdraw,
} from './ResourceEngine.ts';

/**
 * Shelter systems: climate, electricity, indoor environment, equipment wear and maintenance.
 *
 * Simplified physical models (documented in docs/SIMULATION.md):
 * - Temperature: single thermal mass exchanging heat with the ground and with outside air.
 * - Air quality / humidity: well-mixed room; air exchange pulls them towards outside values.
 * - Electricity: hourly energy balance with priority-ordered loads and a battery buffer.
 */

const TWO_PI = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// Climate (deterministic per seed and day: weather never depends on player decisions)
// ---------------------------------------------------------------------------------------------

export function computeWeather(
  seed: number,
  time: TimeInfo,
  scenario: ScenarioDefinition,
): WeatherState {
  const c = scenario.climate;
  const seasonal = Math.cos((TWO_PI * (time.dayOfYear - c.coldestDayOfYear)) / 365);
  const groundSeasonal = Math.cos(
    (TWO_PI * (time.dayOfYear - c.coldestDayOfYear - c.groundLagDays)) / 365,
  );
  const tempNoise = (hashRandom(seed, 'temp', time.dayIndex) - 0.5) * 4;
  const sunNoise = hashRandom(seed, 'sun', time.dayIndex) * 2 - 1;
  return {
    dayIndex: time.dayIndex,
    sunlight: clamp(c.sunlight.mean + c.sunlight.spread * sunNoise, 0.05, 1),
    outsideMeanC: c.outsideMeanC - c.outsideSeasonalAmplitudeC * seasonal + tempNoise,
    groundC: c.groundMeanC - c.groundSeasonalAmplitudeC * groundSeasonal,
  };
}

export function outsideTemperature(
  weather: WeatherState,
  hourOfDay: number,
  scenario: ScenarioDefinition,
): number {
  // Daily cycle peaking mid-afternoon (15:00).
  return (
    weather.outsideMeanC +
    scenario.climate.outsideDailyAmplitudeC * Math.cos((TWO_PI * (hourOfDay - 15)) / 24)
  );
}

export function daylightHours(dayOfYear: number, scenario: ScenarioDefinition): number {
  const { min, max } = scenario.climate.daylightHours;
  // Shortest day around 21 December (day 355).
  return (min + max) / 2 - ((max - min) / 2) * Math.cos((TWO_PI * (dayOfYear - 355)) / 365);
}

/** Share (0–1) of peak solar output for a clock hour, before cloud cover and condition. */
export function solarFactor(
  dayOfYear: number,
  hourOfDay: number,
  scenario: ScenarioDefinition,
): number {
  const { min, max } = scenario.climate.daylightHours;
  const length = daylightHours(dayOfYear, scenario);
  const sunrise = 12.5 - length / 2;
  const x = (hourOfDay + 0.5 - sunrise) / length;
  if (x <= 0 || x >= 1) return 0;
  const noonIntensity = 0.5 + 0.5 * clamp01((length - min) / (max - min));
  return Math.sin(Math.PI * x) * noonIntensity;
}

// ---------------------------------------------------------------------------------------------
// Electricity
// ---------------------------------------------------------------------------------------------

export interface PowerRequest {
  essentials: boolean;
  ventilationW: number;
  filtrationW: number;
  heatingW: number;
}

/**
 * Runs generation, load allocation and battery flow for one hour.
 * Loads are served in priority order: essentials → ventilation → filtration → heating.
 */
export function runPowerSystem(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
): void {
  const { config, scenario } = content;
  const sh = draft.shelter;
  const eq = sh.equipment;
  const res = draft.resources;
  const pcfg = config.shelter.power;
  const caps = getCapacities(eq, content);

  // Requested loads.
  const ventOn = isOperational(eq.ventilation);
  const wantFilter = filtrationWanted(draft, content);
  const requests = {
    essentials: pcfg.essentialsW,
    ventilation: ventOn ? pcfg.ventilationW[draft.decisions.ventilation] : 0,
    filtration: wantFilter
      ? (equipmentDefinition('waterFiltration', content).params.powerW ?? 0)
      : 0,
    heating: config.shelter.thermal.heaterW[draft.decisions.heating],
  };

  // Solar.
  let solarW = 0;
  if (isOperational(eq.solarPanels)) {
    const peak = equipmentDefinition('solarPanels', content).params.peakW ?? 0;
    const cloud = 0.25 + 0.75 * draft.weather.sunlight;
    solarW =
      peak *
      solarFactor(time.dayOfYear, time.hourOfDay, scenario) *
      cloud *
      efficiency(eq.solarPanels, content);
  }

  // Generator: automatic with hysteresis on battery state of charge.
  let generatorW = 0;
  const gen = eq.backupGenerator;
  if (gen && isOperational(gen) && res.fuelL > 0) {
    const g = equipmentDefinition('backupGenerator', content);
    const soc = caps.batteryWh > 0 ? res.batteryWh / caps.batteryWh : 0;
    if (!sh.generatorRunning && soc < (g.params.startBelowSoc ?? 0)) sh.generatorRunning = true;
    if (sh.generatorRunning && soc >= (g.params.stopAboveSoc ?? 1)) sh.generatorRunning = false;
    if (sh.generatorRunning) {
      const fuelNeeded = g.params.fuelLph ?? 0;
      const fuelUsed = withdraw(res, 'fuelL', fuelNeeded);
      const runFraction = fuelNeeded > 0 ? fuelUsed / fuelNeeded : 0;
      generatorW = (g.params.outputW ?? 0) * efficiency(gen, content) * runFraction;
      gen.condition = Math.max(0, gen.condition - g.degradation.wearPerUse * runFraction);
    }
  } else {
    sh.generatorRunning = false;
  }

  // Allocation.
  const supply = solarW + generatorW;
  let available = supply + res.batteryWh;
  const fractions = { essentials: 1, ventilation: 1, filtration: 1, heating: 1 };
  let used = 0;
  for (const key of ['essentials', 'ventilation', 'filtration', 'heating'] as const) {
    const req = requests[key];
    if (req <= 0) continue;
    const given = Math.min(req, available);
    available -= given;
    used += given;
    fractions[key] = given / req;
  }

  // Battery flow.
  const net = supply - used;
  const battery = eq.batteryStorage;
  if (net >= 0) {
    deposit(res, 'batteryWh', net * pcfg.batteryChargeEfficiency, caps.batteryWh);
  } else {
    const drawn = withdraw(res, 'batteryWh', -net);
    if (battery && isOperational(battery)) {
      const share =
        caps.batteryWh > 0
          ? (caps.batteryWh - content.scenario.baseShelter.batteryCapacityWh) / caps.batteryWh
          : 0;
      const wear = equipmentDefinition('batteryStorage', content).degradation.wearPerUse;
      battery.condition = Math.max(0, battery.condition - (drawn * share * wear) / 1000);
    }
  }
  res.batteryWh = Math.max(
    0,
    res.batteryWh - (res.batteryWh * pcfg.batterySelfDischargePerDay) / 24,
  );

  const demand =
    requests.essentials + requests.ventilation + requests.filtration + requests.heating;
  const status: PowerStatus =
    fractions.essentials < 1 ? 'outage' : used + 1e-9 < demand ? 'limited' : 'normal';

  sh.power = {
    solarW,
    generatorW,
    demandW: demand,
    suppliedW: used,
    status,
    loads: fractions,
  };

  // Water treatment uses whatever power it received.
  if (wantFilter) runFiltration(draft, content, fractions.filtration);
}

// ---------------------------------------------------------------------------------------------
// Indoor environment
// ---------------------------------------------------------------------------------------------

/** Fraction of indoor air renewed per hour. */
export function airExchangeRate(
  shelter: ShelterState,
  draft: SimulationState,
  content: SimulationContent,
): number {
  const air = content.config.shelter.air;
  const eq = shelter.equipment;
  let passive = air.passiveExchange;
  if (isOperational(eq.thermalInsulation)) {
    passive *= equipmentDefinition('thermalInsulation', content).params.passiveExchangeFactor ?? 1;
  }
  const cracks = air.crackExchange * (1 - shelter.structural / 100);
  const vent =
    air.ventilationExchange[draft.decisions.ventilation] *
    shelter.power.loads.ventilation *
    efficiency(eq.ventilation, content);
  return passive + cracks + vent;
}

export function updateEnvironment(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  occupant: 'asleep' | ActivityLevel,
): void {
  const { config, scenario } = content;
  const sh = draft.shelter;
  const eq = sh.equipment;
  const thermal = config.shelter.thermal;
  const air = config.shelter.air;

  const exchange = airExchangeRate(sh, draft, content);

  // Temperature.
  let groundLoss = thermal.groundLossWPerC;
  if (isOperational(eq.thermalInsulation)) {
    const reduction =
      equipmentDefinition('thermalInsulation', content).params.heatLossReduction ?? 0;
    groundLoss *= 1 - reduction * efficiency(eq.thermalInsulation, content);
  }
  const heatIn =
    thermal.bodyHeatW[occupant] +
    thermal.heaterW[draft.decisions.heating] * sh.power.loads.heating +
    config.shelter.power.essentialsW * sh.power.loads.essentials +
    (sh.generatorRunning ? thermal.generatorWasteHeatW : 0);
  const outside = outsideTemperature(draft.weather, time.hourOfDay, scenario);
  const heatOut =
    groundLoss * (sh.temperatureC - draft.weather.groundC) +
    thermal.airExchangeLossWPerC * exchange * (sh.temperatureC - outside);
  sh.temperatureC = clamp(
    sh.temperatureC + (heatIn - heatOut) / thermal.heatCapacityWhPerC,
    -20,
    50,
  );

  // Air quality.
  const ventilated =
    sh.power.loads.ventilation > 0 &&
    isOperational(eq.ventilation) &&
    draft.decisions.ventilation !== 'off';
  const fumes = sh.generatorRunning ? air.generatorFumesPerHour * (ventilated ? 0.3 : 1) : 0;
  sh.airQuality = clampPercent(
    sh.airQuality + exchange * (100 - sh.airQuality) - air.occupantLoadPerHour[occupant] - fumes,
  );

  // Humidity.
  const moisture =
    air.occupantMoisturePerHour + sh.leakRateLph * air.leakMoisturePerLiter + sh.seepage;
  sh.humidity = clamp(
    sh.humidity + moisture - exchange * (sh.humidity - air.outsideHumidity),
    15,
    100,
  );
  sh.seepage = Math.max(0, sh.seepage - air.seepageDecayPerHour);
}

// ---------------------------------------------------------------------------------------------
// Wear, maintenance and structure
// ---------------------------------------------------------------------------------------------

/** Hourly wear. Returns log entries for equipment that broke down this hour. */
export function applyWear(draft: SimulationState, content: SimulationContent): LogDraft[] {
  const ecfg = content.config.shelter.equipment;
  const sh = draft.shelter;
  const logs: LogDraft[] = [];
  const humidityFactor =
    sh.humidity > ecfg.humidityWearThreshold
      ? 1 +
        ((sh.humidity - ecfg.humidityWearThreshold) / (100 - ecfg.humidityWearThreshold)) *
          ecfg.humidityWearMultiplier
      : 1;

  for (const def of content.catalog) {
    const eq = sh.equipment[def.id];
    if (!eq.installed) continue;
    eq.hoursSinceMaintenance += 1;
    if (def.kind === 'supply' || eq.condition <= 0) continue;

    let wear = def.degradation.wearPerHour;
    if (def.id === 'ventilation') {
      // Fans only wear while running; high speed wears faster.
      const level = draft.decisions.ventilation;
      wear *= eq.failed || level === 'off' ? 0 : level === 'high' ? 1.5 : 1;
    }
    if (def.degradation.humiditySensitive) wear *= humidityFactor;
    eq.condition = Math.max(0, eq.condition - wear);

    if (eq.condition <= 0 && !eq.failed) {
      eq.failed = true;
      logs.push({
        eventId: `breakdown-${def.id}`,
        title: `${def.name} broke down`,
        message: `${def.name} is worn out and has stopped working. Maintenance can bring it back.`,
        severity: 'warning',
        category: 'equipment',
        origin: 'consequence',
      });
    }
  }
  return logs;
}

export interface WorkConditions {
  physicalCondition: number;
  fatigue: number;
  injury: number;
}

/** Work efficiency (0.2–1) from the occupant's condition and lighting. */
export function workEfficiency(
  work: WorkConditions,
  shelter: ShelterState,
  content: SimulationContent,
): number {
  const lit =
    shelter.power.loads.essentials >= 1 ? 1 : content.config.shelter.equipment.darkRepairFactor;
  const body =
    (0.5 + 0.5 * (work.physicalCondition / 100)) *
    (1 - work.fatigue / 200) *
    (1 - work.injury / 200);
  return clamp(body * lit, 0.2, 1);
}

/** One hour of maintenance on the chosen target. Returns log entries for repairs completed. */
export function performMaintenance(
  draft: SimulationState,
  content: SimulationContent,
  work: WorkConditions,
): LogDraft[] {
  const target = draft.decisions.maintenanceTarget;
  const ecfg = content.config.shelter.equipment;
  const sh = draft.shelter;
  const eff = workEfficiency(work, sh, content);
  const logs: LogDraft[] = [];

  if (target === 'none') return logs;

  if (target === 'structure') {
    const cap = Math.max(ecfg.structureRepairCap, sh.structural);
    sh.structural = Math.min(cap, sh.structural + ecfg.structureRepairPerHour * eff);
    sh.seepage *= 0.5;
    return logs;
  }

  const eq = sh.equipment[target];
  const def = equipmentDefinition(target, content);
  if (!eq.installed || !def.maintainable) return logs;

  eq.condition = Math.min(100, eq.condition + ecfg.repairPerHour * eff);
  eq.hoursSinceMaintenance = 0;

  if (eq.failed && eq.condition >= ecfg.returnToServiceCondition) {
    eq.failed = false;
    logs.push({
      eventId: `repaired-${target}`,
      title: `${def.name} repaired`,
      message: `${def.name} is back in service.`,
      severity: 'info',
      category: 'equipment',
      origin: 'player',
    });
  }
  if (target === 'waterTank' && sh.leakRateLph > 0) {
    sh.leakRateLph = 0;
    logs.push({
      eventId: 'leak-repaired',
      title: 'Leak sealed',
      message: 'The water tank leak has been sealed.',
      severity: 'info',
      category: 'water',
      origin: 'player',
    });
  }
  return logs;
}

/** Daily slow deterioration of a damaged structure. */
export function applyStructuralDecay(draft: SimulationState, content: SimulationContent): void {
  const s = content.config.structure;
  const sh = draft.shelter;
  if (sh.structural >= s.decayThreshold) return;
  let decay = s.decayPerDay;
  if (isOperational(sh.equipment.structuralReinforcement)) {
    decay *=
      1 - (equipmentDefinition('structuralReinforcement', content).params.decayReduction ?? 0);
  }
  sh.structural = Math.max(0, sh.structural - decay);
}

/** Equipment the player can target with maintenance. */
export function maintainableEquipment(
  draft: SimulationState,
  content: SimulationContent,
): EquipmentId[] {
  return content.catalog
    .filter((def) => def.maintainable && draft.shelter.equipment[def.id].installed)
    .map((def) => def.id);
}
