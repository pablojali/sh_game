import {
  lanternLit,
  lanternOn,
  salvageOf,
  clockView,
  installedEquipment,
  projectShelter,
  radioWorks,
  resourceView,
  rescueSweeps,
  shakesShelter,
} from '@/engine';
import type { EquipmentId } from '@/types/shelter.types';
import type { Gender, SimulationContent, SimulationState } from '@/types/simulation.types';

/** Everything the shelter illustration needs, as plain values (no game rules). */

export type ItemStatus = 'absent' | 'ok' | 'worn' | 'failed';
export type OccupantCondition = 'good' | 'poor' | 'critical';
/** Where the survivor is in the drawing. */
export type OccupantSpot = 'bed' | 'table' | 'stores' | 'water' | 'power' | 'center' | 'hatch';

export interface ShelterViewModel {
  mode: 'preview' | 'live';
  /** Whose shelter this is: picks the painting (components/shelter/packs). */
  scenarioId: string;
  hourOfDay: number;
  items: Record<EquipmentId, ItemStatus>;
  /** Fill levels, 0–1 (food and water relative to a year's supply). */
  levels: { water: number; food: number; battery: number; medical: number };
  temperatureC: number;
  airQuality: number;
  humidity: number;
  structural: number;
  raining: boolean;
  /** Radio receiver: off (absent, broken or unpowered), on, or receiving the evening broadcast. */
  radio: 'off' | 'on' | 'live';
  /** A rescue sweep is in the district today. */
  rescueNearby: boolean;
  /** Who is waiting at the hatch: the army on the last day, or the helicopter that evacuated you. */
  arrival: 'none' | 'army' | 'helicopter';
  generatorRunning: boolean;
  ventilating: boolean;
  powered: boolean;
  /** The ceiling lights are on: powered, and the survivor is up and at home. */
  lightsOn: boolean;
  /** The crank lantern found on a trip: none yet, put out, lit, or lit but run down. */
  lantern: 'none' | 'out' | 'lit' | 'dark';
  solarOutput: number;
  occupant: {
    gender: Gender;
    asleep: boolean;
    alive: boolean;
    condition: OccupantCondition;
    /** Outside the shelter searching for supplies. */
    away: boolean;
    spot: OccupantSpot;
    /** Sitting down to a meal at the desk. */
    eating: boolean;
    /** Kneeling at maintenance work indoors. */
    repairing: boolean;
  };
  /** Log seq of the latest earthquake or aftershock (0 when none): the view shakes when it changes. */
  quakeSeq: number;
}

/** The army convoy shows up on the surface this many hours before it knocks on the last day. */
const ARMY_LEAD_HOURS = 8;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Supplies for the whole scenario at the default rations: a full store in the drawing. */
function fullStores(content: SimulationContent) {
  const d = content.config.defaultDecisions;
  const days = content.scenario.durationDays;
  return {
    kcal: days * d.foodRation * content.config.human.nutrition.fullRationKcalPerDay,
    waterL: days * d.waterRationL,
  };
}

function emptyItems(): Record<EquipmentId, ItemStatus> {
  return {
    solarPanels: 'absent',
    batteryStorage: 'absent',
    rainCollector: 'absent',
    ventilation: 'absent',
    backupGenerator: 'absent',
    medicalSupplies: 'absent',
    radio: 'absent',
    foodLittle: 'absent',
    foodMedium: 'absent',
    foodLots: 'absent',
    waterLittle: 'absent',
    waterMedium: 'absent',
    waterLots: 'absent',
  };
}

/** Small deterministic hash so the survivor's naps are stable for a given hour. */
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function occupantSpot(
  game: SimulationState,
  content: SimulationContent,
  hour: number,
): OccupantSpot {
  const h = game.human;
  if (!h.alive || h.asleep) return 'bed';
  const d = game.decisions;
  const schedule = content.config.schedule;
  if (d.maintenanceTarget !== 'none' && schedule.maintenanceHours.includes(hour)) {
    switch (d.maintenanceTarget) {
      case 'solarPanels':
      case 'rainCollector':
        return 'hatch';
      case 'ventilation':
        return 'stores';
      case 'batteryStorage':
      case 'backupGenerator':
        return 'power';
      case 'structure':
        return 'center';
      default:
        return 'center';
    }
  }
  if (schedule.mealHours.includes(hour)) return 'table';
  if (d.activity === 'rest' && hash(game.tick) % 3 === 0) return 'bed';
  // Otherwise they stand still in the middle of the room, waiting for orders: they only move to
  // eat, sleep, rest or fix something.
  return 'center';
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
  const hour = clockView(game, content).hourOfDay;
  const condition: OccupantCondition = h.health < 25 ? 'critical' : h.health < 55 ? 'poor' : 'good';
  const away = game.expedition !== null && game.status === 'running';
  const spot: OccupantSpot = away ? 'hatch' : occupantSpot(game, content, hour);
  const quake = game.events
    .filter((e) => shakesShelter(content.scenario.disasterType, e.eventId))
    .at(-1);
  const rainThreshold =
    content.catalog.find((c) => c.id === 'rainCollector')?.params.rainBelowSunlight ?? 0;
  return {
    mode: 'live',
    scenarioId: content.scenario.id,
    hourOfDay: hour,
    items,
    levels: {
      water: clamp01(r.potableWaterL / fullStores(content).waterL),
      food: clamp01(r.foodKcal / fullStores(content).kcal),
      battery: clamp01(r.batteryPercent / 100),
      medical: clamp01(r.medicalUnits / 12),
    },
    temperatureC: sh.temperatureC,
    airQuality: sh.airQuality,
    humidity: sh.humidity,
    structural: sh.structural,
    raining: game.weather.sunlight < rainThreshold,
    radio: !radioWorks(game) ? 'off' : hour === content.config.radio.broadcastHour ? 'live' : 'on',
    rescueNearby: rescueSweeps(game.seed, content).some(
      (w) => game.tick / 24 >= w.fromDay && game.tick / 24 < w.toDay + 1,
    ),
    arrival:
      game.status === 'rescued'
        ? 'helicopter'
        : game.status === 'survived' ||
            (game.status === 'running' &&
              game.tick >= content.scenario.durationDays * 24 - ARMY_LEAD_HOURS)
          ? 'army'
          : 'none',
    generatorRunning: sh.generatorRunning,
    ventilating:
      sh.power.loads.ventilation > 0 &&
      game.decisions.ventilation !== 'off' &&
      items.ventilation === 'ok',
    powered: (sh.power.loads.lights ?? sh.power.loads.essentials) >= 1,
    lightsOn:
      (sh.power.loads.lights ?? sh.power.loads.essentials) >= 1 && h.alive && !h.asleep && !away,
    lantern: lanternLit(game, content)
      ? 'lit'
      : !salvageOf(sh).lantern
        ? 'none'
        : lanternOn(game)
          ? 'dark'
          : 'out',
    solarOutput: sh.power.solarW,
    occupant: {
      gender: game.character?.gender ?? 'male',
      asleep: h.asleep,
      alive: h.alive,
      condition,
      away,
      spot,
      eating: spot === 'table' && content.config.schedule.mealHours.includes(hour),
      repairing:
        !away &&
        spot !== 'hatch' &&
        spot !== 'bed' &&
        game.decisions.maintenanceTarget !== 'none' &&
        content.config.schedule.maintenanceHours.includes(hour),
    },
    quakeSeq: quake?.seq ?? 0,
  };
}

export function previewShelterModel(
  purchased: readonly EquipmentId[],
  content: SimulationContent,
  gender: Gender = 'male',
): ShelterViewModel {
  const items = emptyItems();
  for (const id of purchased) items[id] = 'ok';
  const projection = projectShelter(purchased, content);
  const base = content.scenario.baseShelter;
  return {
    mode: 'preview',
    scenarioId: content.scenario.id,
    hourOfDay: 12,
    items,
    levels: {
      water: clamp01(projection.drinkingWaterL / fullStores(content).waterL),
      food: clamp01(projection.foodKcal / fullStores(content).kcal),
      battery: base.batteryChargeFraction,
      medical: clamp01(projection.medicalUnits / 12),
    },
    temperatureC: base.temperatureC,
    airQuality: base.airQuality,
    humidity: base.humidity,
    structural: 100,
    raining: false,
    radio: purchased.includes('radio') ? 'on' : 'off',
    rescueNearby: false,
    arrival: 'none',
    generatorRunning: false,
    ventilating: purchased.includes('ventilation'),
    powered: true,
    lightsOn: true,
    lantern: 'none',
    solarOutput: purchased.includes('solarPanels') ? 1 : 0,
    occupant: {
      gender,
      asleep: false,
      alive: true,
      condition: 'good',
      away: false,
      spot: 'table',
      eating: false,
      repairing: false,
    },
    quakeSeq: 0,
  };
}
