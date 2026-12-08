import type { SimulationContent } from '../types/simulation.types.ts';

/**
 * The first part of every disaster is spent sealed in: nobody leaves the shelter, whatever runs
 * out. Returns the number of survival days the hatch stays shut (day indices `0 … n-1`).
 */
export function lockdownDays(content: SimulationContent): number {
  return Math.ceil(content.scenario.durationDays * content.config.expedition.lockdownFraction);
}

export function inLockdown(tick: number, content: SimulationContent): boolean {
  return Math.floor(tick / 24) < lockdownDays(content);
}
