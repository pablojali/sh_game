import type { SalvageItem } from '../types/config.types.ts';
import type { EquipmentId, SalvageState, ShelterState } from '../types/shelter.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { hashRandom, type RandomGenerator } from './RandomGenerator.ts';
import { deposit } from './ResourceEngine.ts';

/**
 * Equipment found on trips outside: a first-aid kit, a crank lantern or radio, tools, a folding
 * solar panel, a portable power station, a jerrycan. It must fit in the pack, and only things
 * that would help right now are picked up.
 */

export const NO_SALVAGE: SalvageState = { solarW: 0, batteryWh: 0, lantern: false, found: [] };

export function salvageOf(shelter: ShelterState): SalvageState {
  return shelter.salvage ?? NO_SALVAGE;
}

/** Whether the shelter has a crank lantern and the player keeps it lit. */
export function lanternLit(state: Pick<SimulationState, 'shelter' | 'decisions'>): boolean {
  return salvageOf(state.shelter).lantern && state.decisions.lantern !== false;
}

/** The installed piece of equipment most in need of repair, if any is worn below 75 %. */
function mostWorn(draft: SimulationState, content: SimulationContent) {
  let worst: { id: EquipmentId; score: number } | null = null;
  for (const def of content.catalog) {
    const eq = draft.shelter.equipment[def.id];
    if (!eq.installed || def.kind === 'supply') continue;
    const score = eq.failed ? -1 : eq.condition;
    if (score >= 75) continue;
    if (!worst || score < worst.score) worst = { id: def.id, score };
  }
  if (!worst) return null;
  const id = worst.id;
  const def = content.catalog.find((d) => d.id === id);
  return def ? { id, def } : null;
}

function useful(item: SalvageItem, draft: SimulationState, content: SimulationContent): boolean {
  const eq = draft.shelter.equipment;
  if (item.lantern) return !salvageOf(draft.shelter).lantern;
  if (item.radio) return !eq.radio.installed || eq.radio.failed || eq.radio.condition < 50;
  if (item.fuelL) return eq.backupGenerator.installed;
  if (item.repair) return mostWorn(draft, content) !== null;
  return true;
}

/** Applies the item to the draft and returns what it does, for the log. */
function apply(item: SalvageItem, draft: SimulationState, content: SimulationContent): string {
  const sh = draft.shelter;
  const r = draft.resources;
  const s = { ...salvageOf(sh), found: [...salvageOf(sh).found] };
  let effect = '';
  if (item.medicalUnits) {
    r.medicalUnits += item.medicalUnits;
    effect = `+${String(item.medicalUnits)} medical units`;
  } else if (item.lantern) {
    s.lantern = true;
    s.found.push(item.name);
    effect =
      'light that needs no power (lit from Orders), so repairs keep their pace in a blackout';
  } else if (item.radio) {
    const radio = sh.equipment.radio;
    const replaced = radio.installed;
    Object.assign(radio, {
      installed: true,
      failed: false,
      condition: Math.max(radio.condition, 80),
      hoursSinceMaintenance: 0,
    });
    effect = replaced
      ? 'it replaces your damaged set'
      : 'every evening at 20:00 you can hear the news';
  } else if (item.repair) {
    const target = mostWorn(draft, content);
    if (target) {
      const eq = sh.equipment[target.id];
      eq.condition = Math.min(100, eq.condition + item.repair);
      if (eq.condition >= content.config.shelter.equipment.returnToServiceCondition)
        eq.failed = false;
      effect = `you fix up the ${target.def.name.toLowerCase()} (${String(Math.round(eq.condition))}%)`;
    }
  } else if (item.solarW) {
    s.solarW += item.solarW;
    s.found.push(item.name);
    effect = `up to ${String(item.solarW)} W more by day`;
  } else if (item.batteryWh) {
    s.batteryWh += item.batteryWh;
    s.found.push(item.name);
    effect = `${String(item.batteryWh)} Wh more battery storage`;
  } else if (item.fuelL) {
    r.fuelL += item.fuelL;
    effect = `${String(item.fuelL)} L more for the generator`;
  }
  sh.salvage = s;
  return effect;
}

/**
 * May find one item on a successful trip. Returns its weight (taken from the pack) and a
 * sentence for the log, or null. Mutates the draft.
 */
export function findSalvage(
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
  outcome: 'cache' | 'supplies' | 'scraps',
  packKg: number,
): { kg: number; text: string } | null {
  const cfg = content.config.expedition.salvage;
  const lucky = rng.chance(cfg.chance[outcome]);
  const roll = rng.next();
  if (!lucky) return null;
  const pool = cfg.items.filter((i) => i.kg <= packKg && useful(i, draft, content));
  const total = pool.reduce((sum, i) => sum + i.weight, 0);
  if (total <= 0) return null;
  let left = roll * total;
  const item = pool.find((i) => (left -= i.weight) < 0) ?? pool.at(-1);
  if (!item) return null;
  const effect = apply(item, draft, content);
  const article = /^[aeiou]/i.test(item.name) ? 'an' : 'a';
  return {
    kg: item.kg,
    text: `You also found ${article} ${item.name} (${String(item.kg)} kg): ${effect}.`,
  };
}

/**
 * The relief crate of a trip with the video watched: one sure find, among the salvage that would
 * help right now (any weight: the crate is carried apart from the pack) or a box of rations.
 * Picked by hash so the rest of the game's random stream is untouched. Mutates the draft.
 */
export function openReliefCrate(
  draft: SimulationState,
  content: SimulationContent,
  departedTick: number,
  waterCapacityL: number,
): string {
  const rations = content.config.expedition.reliefCrate.rations;
  const pool: { weight: number; item: SalvageItem | null }[] = [
    ...content.config.expedition.salvage.items
      .filter((i) => useful(i, draft, content))
      .map((item) => ({ weight: item.weight, item })),
    { weight: rations.weight, item: null },
  ];
  const total = pool.reduce((sum, p) => sum + p.weight, 0);
  let left = hashRandom(draft.seed, 'relief-crate', departedTick) * total;
  const pick = pool.find((p) => (left -= p.weight) < 0) ?? pool.at(-1);
  const lead = 'On the way back you spot a relief crate marked with a red cross';
  if (!pick?.item) {
    draft.resources.foodKcal += rations.kcal;
    const liters = deposit(draft.resources, 'potableWaterL', rations.waterL, waterCapacityL);
    return `${lead}: a ${rations.name} (${rations.kcal.toLocaleString('en-US')} kcal${liters > 0 ? `, ${liters.toFixed(1)} L` : ''}).`;
  }
  const effect = apply(pick.item, draft, content);
  const article = /^[aeiou]/i.test(pick.item.name) ? 'an' : 'a';
  return `${lead}: ${article} ${pick.item.name}, ${effect}.`;
}
