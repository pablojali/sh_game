import { earthquakeShelter } from './earthquake';
import type { ShelterPack } from './types';

export * from './types';

/**
 * Each scenario's shelter, by scenario id. A scenario without its own painting yet borrows the
 * earthquake shelter, so a new disaster can be played before its art is done.
 */
const PACKS: Record<string, ShelterPack> = {
  earthquake: earthquakeShelter,
};

export function shelterPack(scenarioId: string): ShelterPack {
  return PACKS[scenarioId] ?? earthquakeShelter;
}
