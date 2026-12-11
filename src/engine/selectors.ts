import { say } from './text.ts';
import type { EquipmentDefinition, EquipmentState } from '../types/shelter.types.ts';
import type {
  MaintenanceTarget,
  SimulationContent,
  SimulationState,
} from '../types/simulation.types.ts';
import { getCapacities } from './ResourceEngine.ts';
import { getTimeInfo, survivalProgress, type TimeInfo } from './TimeEngine.ts';

/**
 * Read-only views derived from the state for display. Keeps formulas out of UI components.
 */

export type Level = 'good' | 'fair' | 'poor' | 'critical';

/** Classifies a value where higher is better. */
export function levelHigherBetter(value: number, fair = 60, poor = 35, critical = 15): Level {
  return value >= fair ? 'good' : value >= poor ? 'fair' : value >= critical ? 'poor' : 'critical';
}

/** Classifies a value where lower is better. */
export function levelLowerBetter(value: number, fair = 40, poor = 65, critical = 85): Level {
  return value <= fair ? 'good' : value <= poor ? 'fair' : value <= critical ? 'poor' : 'critical';
}

export function temperatureLevel(c: number): Level {
  if (c >= 17 && c <= 25) return 'good';
  if (c >= 13 && c <= 29) return 'fair';
  if (c >= 9 && c <= 33) return 'poor';
  return 'critical';
}

export function bodyTemperatureLevel(c: number): Level {
  const dev = Math.abs(c - 37);
  return dev < 0.6 ? 'good' : dev < 1.1 ? 'fair' : dev < 2 ? 'poor' : 'critical';
}

export interface ResourceView {
  foodKcal: number;
  foodDays: number;
  potableWaterL: number;
  potableCapacityL: number;
  waterDays: number;
  batteryWh: number;
  batteryCapacityWh: number;
  batteryPercent: number;
  medicalUnits: number;
  fuelL: number;
}

export function resourceView(state: SimulationState, content: SimulationContent): ResourceView {
  const r = state.resources;
  const caps = getCapacities(state.shelter.equipment, content, state.shelter.salvage);
  const kcalPerDay =
    state.decisions.foodRation * content.config.human.nutrition.fullRationKcalPerDay;
  return {
    foodKcal: r.foodKcal,
    foodDays: kcalPerDay > 0 ? r.foodKcal / kcalPerDay : Infinity,
    potableWaterL: r.potableWaterL,
    potableCapacityL: caps.potableWaterL,
    waterDays:
      state.decisions.waterRationL > 0 ? r.potableWaterL / state.decisions.waterRationL : Infinity,
    batteryWh: r.batteryWh,
    batteryCapacityWh: caps.batteryWh,
    batteryPercent: caps.batteryWh > 0 ? (r.batteryWh / caps.batteryWh) * 100 : 0,
    medicalUnits: r.medicalUnits,
    fuelL: r.fuelL,
  };
}

export interface EquipmentView {
  definition: EquipmentDefinition;
  state: EquipmentState;
  status: 'operational' | 'worn' | 'failed';
}

export function installedEquipment(
  state: SimulationState,
  content: SimulationContent,
): EquipmentView[] {
  return content.catalog
    .filter((def) => state.shelter.equipment[def.id].installed && def.kind === 'installation')
    .map((def) => {
      const eq = state.shelter.equipment[def.id];
      const status =
        eq.failed || eq.condition <= 0 ? 'failed' : eq.condition < 40 ? 'worn' : 'operational';
      return { definition: def, state: eq, status };
    });
}

export interface ClockView extends TimeInfo {
  progress: number;
  daysRemaining: number;
  dateLabel: string;
  timeLabel: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How a calendar date is written: short (`14 Mar`), with the year, or long (`14 March`). */
export type DateStyle = 'short' | 'year' | 'long';
export type DateFormatter = (year: number, month: number, day: number, style: DateStyle) => string;

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const englishDate: DateFormatter = (year, month, day, style) =>
  style === 'long'
    ? `${MONTHS_LONG[month - 1] ?? ''} ${String(day)}`
    : `${String(day)} ${MONTHS[month - 1] ?? ''}${style === 'year' ? ` ${String(year)}` : ''}`;

let formatDate: DateFormatter = englishDate;

/**
 * Lets the app write dates in the player's language (the engine itself stays language-free and
 * writes English, e.g. in tests and scripts).
 */
export function setDateFormatter(formatter: DateFormatter | null): void {
  formatDate = formatter ?? englishDate;
}

export function calendarDate(year: number, month: number, day: number, style: DateStyle): string {
  return formatDate(year, month, day, style);
}

/** Compact timestamp for log entries: calendar date and clock time. */
export function logTimestamp(
  tick: number,
  content: SimulationContent,
): { date: string; time: string } {
  const t = getTimeInfo(tick, content.scenario);
  return {
    date: formatDate(t.year, t.month, t.day, 'short'),
    time: `${String(t.hourOfDay).padStart(2, '0')}:00`,
  };
}

export function clockView(state: SimulationState, content: SimulationContent): ClockView {
  const t = getTimeInfo(state.tick, content.scenario);
  return {
    ...t,
    // The last hour ends on the next day's first tick; the count stops at the scenario length.
    dayNumber: Math.min(t.dayNumber, content.scenario.durationDays),
    progress: survivalProgress(state.tick, content.scenario),
    daysRemaining: Math.max(0, content.scenario.durationDays - state.tick / 24),
    dateLabel: formatDate(t.year, t.month, t.day, 'year'),
    timeLabel: `${String(t.hourOfDay).padStart(2, '0')}:00`,
  };
}

export interface MaintenanceSuggestion {
  target: MaintenanceTarget;
  reason: string;
}

/**
 * Ranks what most needs attention: broken equipment, then the most worn item,
 * then the structure. Advisory only — the player decides.
 */
export function maintenanceSuggestions(
  state: SimulationState,
  content: SimulationContent,
): MaintenanceSuggestion[] {
  const sh = state.shelter;
  const list: (MaintenanceSuggestion & { score: number })[] = [];
  for (const def of content.catalog) {
    const eq = sh.equipment[def.id];
    if (!eq.installed || !def.maintainable) continue;
    if (eq.failed)
      list.push({
        target: def.id,
        reason: say('log.outOfService', { name: def.name }),
        score: 300 - eq.condition,
      });
    else if (eq.condition < 75)
      list.push({
        target: def.id,
        reason: say('log.worn', { name: def.name, pct: Math.round(eq.condition) }),
        score: 100 - eq.condition,
      });
  }
  if (sh.structural < content.config.shelter.equipment.structureRepairCap - 5) {
    list.push({
      target: 'structure',
      reason: say('log.structureAt', { pct: Math.round(sh.structural) }),
      score: 85 - sh.structural,
    });
  }
  return list.sort((a, b) => b.score - a.score).map(({ target, reason }) => ({ target, reason }));
}
