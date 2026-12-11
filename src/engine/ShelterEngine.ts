import { say } from './text.ts';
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
import { lanternLit, salvageSolarW } from './salvage.ts';
import { deposit, getCapacities, withdraw } from './ResourceEngine.ts';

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

/**
 * Runs generation, load allocation and battery flow for one hour.
 * Loads are served in priority order: lights → other essentials → ventilation → heating, so the
 * little power a small panel or a nearly flat battery gives goes to the lights first.
 * While the occupant is outside, only the essentials stay on (no heating); while they sleep or
 * are out, the lights are off (`lightsW` less).
 */
export function runPowerSystem(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  occupied = true,
  lightsOn = occupied,
): void {
  const { config, scenario } = content;
  const sh = draft.shelter;
  const eq = sh.equipment;
  const res = draft.resources;
  const pcfg = config.shelter.power;
  const caps = getCapacities(eq, content, sh.salvage);

  // Requested loads.
  const ventOn = isOperational(eq.ventilation);
  const lightsW = Math.min(pcfg.lightsW, pcfg.essentialsW);
  const requests = {
    lights: lightsOn ? lightsW : 0,
    essentials: pcfg.essentialsW - lightsW,
    ventilation: ventOn ? pcfg.ventilationW[draft.decisions.ventilation] : 0,
    heating: occupied ? config.shelter.thermal.heaterW[draft.decisions.heating] : 0,
  };

  // Solar.
  let solarW = 0;
  const sun =
    solarFactor(time.dayOfYear, time.hourOfDay, scenario) * (0.25 + 0.75 * draft.weather.sunlight);
  if (isOperational(eq.solarPanels)) {
    const peak = equipmentDefinition('solarPanels', content).params.peakW ?? 0;
    solarW = peak * sun * efficiency(eq.solarPanels, content);
  }
  // Folding panels found outside, set out at the hatch by day.
  solarW += salvageSolarW(sh, content) * sun;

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
  const fractions = { lights: 1, essentials: 1, ventilation: 1, heating: 1 };
  let used = 0;
  for (const key of ['lights', 'essentials', 'ventilation', 'heating'] as const) {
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

  const demand = requests.lights + requests.essentials + requests.ventilation + requests.heating;
  const status: PowerStatus =
    fractions.lights < 1 || fractions.essentials < 1
      ? 'outage'
      : used + 1e-9 < demand
        ? 'limited'
        : 'normal';

  sh.power = {
    solarW,
    generatorW,
    demandW: demand,
    suppliedW: used,
    status,
    loads: fractions,
  };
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
  const passive = air.passiveExchange;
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
  occupant: 'asleep' | 'away' | ActivityLevel,
): void {
  const { config, scenario } = content;
  const sh = draft.shelter;
  const eq = sh.equipment;
  const thermal = config.shelter.thermal;
  const air = config.shelter.air;

  const exchange = airExchangeRate(sh, draft, content);

  // Temperature.
  const groundLoss = thermal.groundLossWPerC;
  const heatIn =
    (occupant === 'away' ? 0 : thermal.bodyHeatW[occupant]) +
    thermal.heaterW[draft.decisions.heating] * sh.power.loads.heating +
    (config.shelter.power.essentialsW - config.shelter.power.lightsW) * sh.power.loads.essentials +
    config.shelter.power.lightsW * (sh.power.loads.lights ?? sh.power.loads.essentials) +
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
  const load = occupant === 'away' ? 0 : air.occupantLoadPerHour[occupant];
  sh.airQuality = clampPercent(sh.airQuality + exchange * (100 - sh.airQuality) - load - fumes);

  // Humidity.
  const moisture = (occupant === 'away' ? 0 : air.occupantMoisturePerHour) + sh.seepage;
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
        title: say('log.brokeDownTitle', { name: def.name }),
        message: say('log.brokeDown', { name: def.name }),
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

/** Work efficiency (0.2–1) from the occupant's condition and lighting (power or the lantern). */
export function workEfficiency(
  work: WorkConditions,
  shelter: ShelterState,
  content: SimulationContent,
  lantern = false,
): number {
  const lit =
    (shelter.power.loads.lights ?? shelter.power.loads.essentials) >= 1 || lantern
      ? 1
      : content.config.shelter.equipment.darkRepairFactor;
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
  const eff = workEfficiency(work, sh, content, lanternLit(draft, content));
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
      title: say('log.repairedTitle', { name: def.name }),
      message: say('log.repaired', { name: def.name }),
      severity: 'info',
      category: 'equipment',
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
  sh.structural = Math.max(0, sh.structural - s.decayPerDay);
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
