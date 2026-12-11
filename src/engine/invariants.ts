import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { getCapacities } from './ResourceEngine.ts';

/**
 * Consistency checks on a simulation state. Used by the tests and the batch runner to catch
 * impossible values (negative stock, out-of-range stats, broken equipment producing power…).
 * Returns a list of violations; empty means the state is valid.
 */
export function checkInvariants(state: SimulationState, content: SimulationContent): string[] {
  const issues: string[] = [];
  const finite = (name: string, v: number) => {
    if (!Number.isFinite(v)) issues.push(`${name} is not a finite number (${v})`);
  };
  const range = (name: string, v: number, min: number, max: number) => {
    finite(name, v);
    if (v < min - 1e-9 || v > max + 1e-9) issues.push(`${name}=${v} outside [${min}, ${max}]`);
  };

  const r = state.resources;
  const caps = getCapacities(state.shelter.equipment, content, state.shelter.salvage);
  range('food', r.foodKcal, 0, Number.MAX_VALUE);
  range('potable water', r.potableWaterL, 0, caps.potableWaterL);
  range('battery', r.batteryWh, 0, caps.batteryWh);
  range('medical units', r.medicalUnits, 0, Number.MAX_VALUE);
  range('fuel', r.fuelL, 0, Number.MAX_VALUE);

  const h = state.human;
  for (const key of [
    'hunger',
    'hydration',
    'energy',
    'fatigue',
    'health',
    'physicalCondition',
    'injury',
  ] as const) {
    range(`human.${key}`, h[key], 0, 100);
  }
  range('body temperature', h.bodyTemperature, 30, 43);
  const stress = state.stress;
  if (stress) {
    range('stress share', stress.strain, 0, content.config.human.fatigue.stress?.max ?? 100);
    if (stress.strain > h.fatigue + 1e-9) issues.push('stress share above fatigue');
  }
  range('body reserve', h.bodyReserveKcal, 0, Number.MAX_VALUE);
  if (h.alive !== (state.status !== 'deceased'))
    issues.push('alive flag disagrees with game status');
  if (state.expedition && state.status === 'running' && state.expedition.returnTick <= state.tick)
    issues.push('expedition should have returned');
  const pack = state.expedition?.pack;
  if (pack) {
    if (pack.waterL < -1e-9 || pack.foodKcal < -1e-9) issues.push('trip pack below zero');
    const kg = pack.waterL + pack.foodKcal / content.config.expedition.foodKcalPerKg;
    if (kg > content.config.expedition.carryKg + 1e-9) issues.push('trip pack over capacity');
  }
  const last = state.trips.last;
  if (last && last.packKg > last.capacityKg + 0.1) issues.push('trip brought back too much');

  const sh = state.shelter;
  range('temperature', sh.temperatureC, -20, 50);
  range('humidity', sh.humidity, 0, 100);
  range('air quality', sh.airQuality, 0, 100);
  range('structure', sh.structural, 0, 100);
  for (const eq of Object.values(sh.equipment)) {
    range(`${eq.id}.condition`, eq.condition, 0, 100);
    if (!eq.installed && (eq.condition > 0 || eq.failed))
      issues.push(`${eq.id} is not installed but has a condition`);
  }

  const power = sh.power;
  const foundPanels = (sh.salvage?.solarW ?? 0) > 0;
  if ((!sh.equipment.solarPanels.installed || sh.equipment.solarPanels.failed) && !foundPanels) {
    if (power.solarW > 0) issues.push('solar output without working panels');
  }
  if (!sh.equipment.backupGenerator.installed || sh.equipment.backupGenerator.failed) {
    if (power.generatorW > 0) issues.push('generator output without a working generator');
  }
  if (power.suppliedW > power.demandW + 1e-6) issues.push('more power supplied than demanded');

  if (state.tick > content.scenario.durationDays * 24)
    issues.push('tick beyond the end of the scenario');
  for (let i = 1; i < state.events.length; i++) {
    const prev = state.events[i - 1];
    const cur = state.events[i];
    if (prev && cur && (cur.tick < prev.tick || cur.seq <= prev.seq)) {
      issues.push('event log is out of order');
      break;
    }
  }
  return issues;
}
