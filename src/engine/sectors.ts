import type { SectorConfig, SectorId, SectorRules } from '../types/config.types.ts';
import type { DayWindow, SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { hashRandom } from './RandomGenerator.ts';
import { dropOnDay, supplyDrops } from './RadioEngine.ts';

/**
 * The sectors of the exploration map. A trip the player chooses heads for one of them, which
 * shifts the odds of the usual trip (see ExpeditionEngine): what can be found and how much, the
 * dangers, the chance of meeting a rescue team, and how much of the trip is spent getting there.
 *
 * Sectors change with the game: each recent visit leaves a sector more picked over (it recovers
 * as the weeks pass), an aftershock leaves them unstable for a few days, and a supply drop falls
 * in one of them. Everything is derived from the state and the seed (deterministic).
 */

export const SECTOR_IDS: readonly SectorId[] = [
  'residential',
  'commercial',
  'industrial',
  'medical',
];

const RULES_DEFAULTS: SectorRules = {
  depletionPerVisit: 0.12,
  recoverDays: 20,
  unstableDays: 3,
  dropElsewhere: 0.25,
  minSearchHours: 0.5,
};

/** Visits remembered per sector (enough for any `recoverDays`). */
const VISITS_KEPT = 8;

export function sectorRules(content: SimulationContent): SectorRules {
  return content.config.expedition.sectorRules ?? RULES_DEFAULTS;
}

export function sectorConfig(
  content: SimulationContent,
  id: SectorId | undefined,
): SectorConfig | null {
  return (id && content.config.expedition.sectors?.[id]) || null;
}

/** The sectors this scenario offers, in map order. */
export function sectors(content: SimulationContent): SectorId[] {
  const all = content.config.expedition.sectors;
  return all ? SECTOR_IDS.filter((id) => id in all) : [];
}

/** Visits to a sector that still count (within `recoverDays`). */
export function recentVisits(state: SimulationState, content: SimulationContent, id: SectorId) {
  const since = state.tick - sectorRules(content).recoverDays * 24;
  return (state.trips.visits?.[id] ?? []).filter((t) => t > since).length;
}

/** How much is left to find in a sector (1: untouched), after recent visits. */
export function sectorRichness(
  state: SimulationState,
  content: SimulationContent,
  id: SectorId,
): number {
  return (1 - sectorRules(content).depletionPerVisit) ** recentVisits(state, content, id);
}

/** Whether an aftershock shook the area recently (sectors are more dangerous). */
export function unstable(state: SimulationState, content: SimulationContent): boolean {
  const last = state.disaster.lastAftershockTick;
  return last !== null && state.tick - last < sectorRules(content).unstableDays * 24;
}

/** The sector a supply drop falls in (derived from the seed). */
export function dropSector(
  seed: number,
  drop: DayWindow,
  content: SimulationContent,
): SectorId | null {
  const list = sectors(content);
  if (list.length === 0) return null;
  return list[Math.floor(hashRandom(seed, 'drop-sector', drop.fromDay) * list.length)] ?? null;
}

/** The supply drop the survivor knows of in a sector, now or coming (for the map). */
export function knownDropIn(
  state: SimulationState,
  content: SimulationContent,
  id: SectorId,
): DayWindow | null {
  const day = Math.floor(state.tick / 24);
  return (
    state.radio.knownDrops.find(
      (w) => w.toDay >= day && dropSector(state.seed, w, content) === id,
    ) ?? null
  );
}

/** Hours actually spent searching on a trip of `hours` to this sector. */
export function searchHours(content: SimulationContent, id: SectorId | undefined, hours: number) {
  const s = sectorConfig(content, id);
  if (!s) return hours;
  return Math.max(Math.min(hours, sectorRules(content).minSearchHours), hours - s.travelHours);
}

/**
 * The multiplier a supply drop gives the finds of a trip today: full in the drop's sector (or on
 * a trip with no sector), a little elsewhere; 1 if no drop is on.
 */
export function dropFindMultiplier(
  state: SimulationState,
  content: SimulationContent,
  id: SectorId | undefined,
): number {
  const drop = dropOnDay(state.seed, Math.floor(state.tick / 24), content);
  if (!drop) return 1;
  const m = content.config.radio.drops.findMultiplier;
  if (!sectorConfig(content, id) || dropSector(state.seed, drop, content) === id) return m;
  return 1 + (m - 1) * sectorRules(content).dropElsewhere;
}

/** Notes a visit to a sector (at departure). Mutates the draft. */
export function recordVisit(draft: SimulationState, id: SectorId): void {
  const visits = { ...(draft.trips.visits ?? {}) };
  visits[id] = [...(visits[id] ?? []), draft.tick].slice(-VISITS_KEPT);
  draft.trips.visits = visits;
}

/** Notes a building or plot searched in a sector (at departure). Mutates the draft. */
export function recordSpot(draft: SimulationState, id: SectorId, spot: string): void {
  const searched = { ...(draft.trips.searched ?? {}) };
  const list = searched[id] ?? [];
  if (!list.includes(spot)) searched[id] = [...list, spot];
  draft.trips.searched = searched;
}

/** The buildings and plots of a sector searched so far. */
export function searchedSpots(state: SimulationState, id: SectorId): readonly string[] {
  return state.trips.searched?.[id] ?? [];
}

/** Every supply drop and its sector (for tests and the docs). */
export function dropSectors(seed: number, content: SimulationContent) {
  return supplyDrops(seed, content).map((w) => ({ ...w, sector: dropSector(seed, w, content) }));
}
