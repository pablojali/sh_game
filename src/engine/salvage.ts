import { capitalize, midSentence, num, say } from './text.ts';
import type { SalvageItem } from '../types/config.types.ts';
import type { EquipmentId, SalvageState, ShelterState } from '../types/shelter.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { hashRandom, type RandomGenerator } from './RandomGenerator.ts';
import { deposit } from './ResourceEngine.ts';
import type { LogDraft } from './log.ts';

/**
 * Equipment found on trips outside: a first-aid kit, a crank lantern or radio, tools, a folding
 * solar panel, a portable power station, a jerrycan. It must fit in the pack, and only things
 * that would help right now are picked up.
 */

/**
 * Peak watts of the folding panels found so far, at today's config rating (so a save from before
 * the panel was re-rated gets the new value). Falls back to the stored total for unknown names.
 */
export function salvageSolarW(shelter: ShelterState, content: SimulationContent): number {
  const s = salvageOf(shelter);
  const rated = content.config.expedition.salvage.items.filter((i) => i.solarW);
  let total = 0;
  for (const name of s.found) total += rated.find((i) => i.name === name)?.solarW ?? 0;
  return total > 0 ? total : s.solarW;
}

export const NO_SALVAGE: SalvageState = { solarW: 0, batteryWh: 0, lantern: false, found: [] };

export function salvageOf(shelter: ShelterState): SalvageState {
  return shelter.salvage ?? NO_SALVAGE;
}

/** Hours of light left in the crank lantern (0 without one). */
export function lanternCharge(shelter: ShelterState, content: SimulationContent): number {
  const s = salvageOf(shelter);
  if (!s.lantern) return 0;
  return s.lanternChargeH ?? content.config.shelter.lantern.chargeHours;
}

/** Whether the player keeps the crank lantern lit (it gives light only while it has charge). */
export function lanternOn(state: Pick<SimulationState, 'shelter' | 'decisions'>): boolean {
  return salvageOf(state.shelter).lantern && state.decisions.lantern !== false;
}

/**
 * Whether the crank lantern is giving light now: found, lit and not run down, and the survivor
 * is up and at home: it is put out for the night, and while they are outside.
 */
export function lanternLit(
  state: Pick<SimulationState, 'shelter' | 'decisions' | 'human' | 'expedition'>,
  content: SimulationContent,
): boolean {
  return (
    lanternOn(state) &&
    !state.human.asleep &&
    !state.expedition &&
    lanternCharge(state.shelter, content) > 0
  );
}

/** Why the lantern cannot be cranked now, or null if it can. */
export function crankBlocker(state: SimulationState, content: SimulationContent): string | null {
  if (state.status !== 'running' || !state.human.alive) return say('log.gameOver');
  if (!salvageOf(state.shelter).lantern) return say('log.noLantern');
  if (state.expedition) return say('log.youAreOutside');
  if (state.human.asleep) return say('log.asleep');
  if (lanternCharge(state.shelter, content) >= content.config.shelter.lantern.chargeHours)
    return say('log.lanternFull');
  return null;
}

/** Cranks the lantern back to full: a little tiring. Mutates the draft; check `crankBlocker`. */
export function crank(draft: SimulationState, content: SimulationContent): void {
  const cfg = content.config.shelter.lantern;
  draft.shelter.salvage = { ...salvageOf(draft.shelter), lanternChargeH: cfg.chargeHours };
  draft.human.fatigue = Math.min(100, draft.human.fatigue + cfg.crankFatigue);
}

/** One hour with the lantern lit: it runs down, and says so when it goes dark. */
export function drainLantern(draft: SimulationState, content: SimulationContent): LogDraft[] {
  if (!lanternLit(draft, content)) return [];
  const left = Math.max(0, lanternCharge(draft.shelter, content) - 1);
  draft.shelter.salvage = { ...salvageOf(draft.shelter), lanternChargeH: left };
  if (left > 0) return [];
  return [
    {
      eventId: 'lantern-dark',
      title: say('log.lanternDarkTitle'),
      message: say('log.lanternDark'),
      severity: 'info',
      category: 'equipment',
      origin: 'consequence',
    },
  ];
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
    effect = say('log.effectMedical', { count: item.medicalUnits });
  } else if (item.lantern) {
    s.lantern = true;
    s.lanternChargeH = content.config.shelter.lantern.chargeHours;
    s.found.push(item.name);
    effect = say('log.effectLantern');
  } else if (item.radio) {
    const radio = sh.equipment.radio;
    const replaced = radio.installed;
    Object.assign(radio, {
      installed: true,
      failed: false,
      condition: Math.max(radio.condition, 80),
      hoursSinceMaintenance: 0,
    });
    effect = replaced ? say('log.effectRadioReplaces') : say('log.effectRadioNew');
  } else if (item.repair) {
    const target = mostWorn(draft, content);
    if (target) {
      const eq = sh.equipment[target.id];
      eq.condition = Math.min(100, eq.condition + item.repair);
      if (eq.condition >= content.config.shelter.equipment.returnToServiceCondition)
        eq.failed = false;
      effect = say('log.effectFixUp', {
        name: midSentence(target.def.name),
        pct: Math.round(eq.condition),
      });
    }
  } else if (item.solarW) {
    s.solarW += item.solarW;
    s.found.push(item.name);
    effect = say('log.effectSolar', { watts: item.solarW });
  } else if (item.batteryWh) {
    s.batteryWh += item.batteryWh;
    s.found.push(item.name);
    effect = say('log.effectBattery', { wh: item.batteryWh });
  } else if (item.fuelL) {
    r.fuelL += item.fuelL;
    effect = say('log.effectFuel', { liters: item.fuelL });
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
  bias: { salvageChance: number; radioWeight: number; items?: Record<string, number> } = {
    salvageChance: 1,
    radioWeight: 1,
  },
): { kg: number; text: string; name: string; found: string } | null {
  const cfg = content.config.expedition.salvage;
  const lucky = rng.chance(Math.min(1, cfg.chance[outcome] * bias.salvageChance));
  const roll = rng.next();
  if (!lucky) return null;
  const pool = cfg.items.filter((i) => i.kg <= packKg && useful(i, draft, content));
  // The trip's objective favours some finds (a signal trip looks for ways to call for help).
  // And the sector holds some things more than others (tools in the factories, kits at the hospital).
  const weight = (i: SalvageItem) =>
    (i.radio ? i.weight * bias.radioWeight : i.weight) * (bias.items?.[i.id] ?? 1);
  const total = pool.reduce((sum, i) => sum + weight(i), 0);
  if (total <= 0) return null;
  let left = roll * total;
  const item = pool.find((i) => (left -= weight(i)) < 0) ?? pool.at(-1);
  if (!item) return null;
  const effect = apply(item, draft, content);
  return {
    kg: item.kg,
    name: capitalize(item.name),
    text: say('log.foundItem', { item: withArticle(item.name), effect }),
    found: item.name,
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
  if (!pick?.item) {
    draft.resources.foodKcal += rations.kcal;
    const liters = deposit(draft.resources, 'potableWaterL', rations.waterL, waterCapacityL);
    const item = withArticle(rations.name);
    return liters > 0
      ? say('log.crateRationsWater', { item, kcal: num(rations.kcal), liters: num(liters, 1) })
      : say('log.crateRations', { item, kcal: num(rations.kcal) });
  }
  const effect = apply(pick.item, draft, content);
  return say('log.crateItem', { item: withArticle(pick.item.name), effect });
}

/** "a lantern", "an axe" (in English; other languages say it their way). */
export function withArticle(name: string): string {
  return say(/^[aeiou]/i.test(name) ? 'log.articleAn' : 'log.articleA', { name });
}
