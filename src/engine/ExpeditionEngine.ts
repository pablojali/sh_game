import type { ExpeditionOutcome } from '../types/config.types.ts';
import { injure } from './HumanEngine.ts';
import { inLockdown, lockdownDays } from './lockdown.ts';
import { getTimeInfo } from './TimeEngine.ts';
import type {
  ExpeditionState,
  SimulationContent,
  SimulationState,
} from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import type { RandomGenerator } from './RandomGenerator.ts';
import { dropOnDay, sweepOnDay } from './RadioEngine.ts';
import { deposit, getCapacities } from './ResourceEngine.ts';
import { findSalvage, openReliefCrate } from './salvage.ts';

/**
 * Forced trips outside.
 *
 * Nobody starves quietly underground: when food or drinking water runs out, the survivor has to
 * open the hatch and search the ruins. The trip takes several hours and its outcome is drawn from
 * weighted odds (see config.expedition): a supply cache, some supplies, scraps, nothing, an
 * injury, a rescue team — or death. Weak survivors are more likely to die; areas get picked over
 * trip after trip; rescue becomes more likely as the months pass.
 */

const OUTCOMES: readonly ExpeditionOutcome[] = [
  'cache',
  'supplies',
  'scraps',
  'nothing',
  'injured',
  'rescued',
  'killed',
];

/** What ran out, or null if the survivor does not need to leave. */
export function supplyShortage(
  draft: SimulationState,
  content: SimulationContent,
): ExpeditionState['reason'] | null {
  const cfg = content.config.expedition;
  const food = draft.resources.foodKcal < cfg.foodTriggerKcal;
  const water = draft.resources.potableWaterL < cfg.waterTriggerL;
  return food && water ? 'both' : food ? 'food' : water ? 'water' : null;
}

export function isAway(draft: SimulationState): boolean {
  return draft.expedition !== null;
}

/** Why the survivor cannot choose to go out right now, or null if they can. */
/**
 * Past the safe hour to leave today: the trip runs into the dark, and getting hurt or killed is
 * more likely (`lateRiskMultiplier`).
 */
export function lateDeparture(tick: number, content: SimulationContent): boolean {
  return (
    getTimeInfo(tick, content.scenario).hourOfDay > content.config.expedition.latestDepartureHour
  );
}

export function voluntaryTripBlocker(
  state: SimulationState,
  content: SimulationContent,
  asleepNow: boolean,
): string | null {
  if (state.status !== 'running') return 'The game is over.';
  if (state.expedition) return 'Already outside.';
  if (inLockdown(state.tick, content))
    return `The hatch stays sealed until day ${String(lockdownDays(content) + 1)}.`;
  if (asleepNow) return 'It is the middle of the night.';
  if (state.tick < state.trips.nextAllowedTick) return 'Too exhausted from the last trip.';
  if (state.human.energy < content.config.human.energy.minForMaintenance)
    return 'Too weak to go out.';
  return null;
}

/** Starts a trip the player chose. Assumes `voluntaryTripBlocker` returned null. */
export function departVoluntarily(draft: SimulationState, content: SimulationContent): LogDraft[] {
  const hours = content.config.expedition.durationHours;
  draft.expedition = {
    reason: 'voluntary',
    departedTick: draft.tick,
    returnTick: draft.tick + hours,
    ...(lateDeparture(draft.tick, content) ? { late: true } : {}),
  };
  draft.trips.count += 1;
  return [
    {
      eventId: 'expedition-depart',
      title: 'Going outside',
      message: `You open the hatch and climb out into the ruins. Back in about ${hours} hours — if all goes well.`,
      severity: 'warning',
      category: 'expedition',
      origin: 'player',
    },
  ];
}

/** Starts a trip if supplies ran out and the survivor may leave now. */
export function maybeDepart(
  draft: SimulationState,
  content: SimulationContent,
  awake: boolean,
): LogDraft[] {
  if (draft.expedition || !awake || draft.tick < draft.trips.nextAllowedTick) return [];
  if (inLockdown(draft.tick, content)) return [];
  const reason = supplyShortage(draft, content);
  if (!reason) return [];
  const hours = content.config.expedition.durationHours;
  draft.expedition = {
    reason,
    departedTick: draft.tick,
    returnTick: draft.tick + hours,
    ...(lateDeparture(draft.tick, content) ? { late: true } : {}),
  };
  draft.trips.count += 1;
  const what = reason === 'both' ? 'food and water' : reason;
  return [
    {
      eventId: 'expedition-depart',
      title: 'Forced to go outside',
      message: `There is no ${what} left. You open the hatch and head into the ruins to search. Back in about ${hours} hours — if all goes well.`,
      severity: 'critical',
      category: 'expedition',
      origin: 'consequence',
    },
  ];
}

/** Outcome weights for the current state (exported for tests and the docs). */
export function outcomeWeights(
  draft: SimulationState,
  content: SimulationContent,
): Record<ExpeditionOutcome, number> {
  const cfg = content.config.expedition;
  const depletion = (1 - cfg.depletionPerTrip) ** Math.max(0, draft.trips.count - 1);
  const day = draft.tick / 24;
  const w = { ...cfg.weights };
  w.cache *= depletion;
  w.supplies *= depletion;
  w.scraps *= depletion;
  w.rescued += cfg.rescuePerDay * day;
  w.killed += cfg.deathPerMissingHealth * (100 - draft.human.health);
  w.injured += draft.human.injury / 10 + (100 - draft.human.physicalCondition) / 20;
  // World events the radio may have announced: the survivor meets the rescue team or the crates.
  const dayIndex = Math.floor(draft.tick / 24);
  if (sweepOnDay(draft.seed, dayIndex, content))
    w.rescued += content.config.radio.sweeps.rescueWeight;
  if (dropOnDay(draft.seed, dayIndex, content)) {
    const m = content.config.radio.drops.findMultiplier;
    w.cache *= m;
    w.supplies *= m;
  }
  // Out after the safe hour: injury or death become `lateRiskMultiplier` times as likely.
  if (draft.expedition?.late) {
    const total = OUTCOMES.reduce((sum, o) => sum + w[o], 0);
    const danger = w.injured + w.killed;
    const target = Math.min(0.95, (cfg.lateRiskMultiplier * danger) / total);
    // Scale the dangers so their share of the total becomes `target`.
    const k = danger > 0 ? (target * (total - danger)) / ((1 - target) * danger) : 1;
    w.injured *= k;
    w.killed *= k;
  }
  return w;
}

function drawOutcome(weights: Record<ExpeditionOutcome, number>, rng: RandomGenerator) {
  const total = OUTCOMES.reduce((sum, o) => sum + weights[o], 0);
  let roll = rng.next() * total;
  for (const o of OUTCOMES) {
    roll -= weights[o];
    if (roll < 0) return o;
  }
  return 'nothing';
}

/** Finishes the trip if this is its last hour. Mutates the draft. */
export function maybeReturn(
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
): LogDraft[] {
  const trip = draft.expedition;
  if (!trip || draft.tick + 1 < trip.returnTick) return [];
  const cfg = content.config.expedition;
  const outcome = drawOutcome(outcomeWeights(draft, content), rng);
  draft.expedition = null;

  const caps = getCapacities(draft.shelter.equipment, content, draft.shelter.salvage);
  const r = draft.resources;
  // Whatever is out there, the survivor brings back only what fits in a pack (`carryKg`),
  // weighted towards what the shelter ran out of.
  const find = (kind: 'cache' | 'supplies' | 'scraps', food: boolean, water: boolean) => {
    const range = cfg.findLoad[kind];
    const load = cfg.carryKg * rng.range(range[0], range[1]);
    // Equipment found on the way goes in the pack first and leaves less room for supplies.
    const item = findSalvage(draft, content, rng, kind, load);
    const kg = Math.max(0, load - (item?.kg ?? 0));
    const waterShare = !water
      ? 0
      : !food
        ? 1
        : trip.reason === 'water'
          ? 0.75
          : trip.reason === 'food'
            ? 0.25
            : 0.5;
    const foodKg = Math.round(kg * (1 - waterShare) * 10) / 10;
    const kcal = Math.round(foodKg * cfg.foodKcalPerKg);
    const liters = deposit(
      r,
      'potableWaterL',
      Math.round(kg * waterShare * 10) / 10,
      caps.potableWaterL,
    );
    r.foodKcal += kcal;
    const parts = [
      kcal > 0 ? `${foodKg.toFixed(1)} kg of food (${kcal.toLocaleString('en-US')} kcal)` : '',
      liters > 0 ? `${liters.toFixed(1)} L of water` : '',
    ].filter(Boolean);
    const supplies = parts.join(' and ') || 'nothing more you could carry';
    return item ? `${supplies}. ${item.text.replace(/\.$/, '')}` : supplies;
  };
  const entry = (title: string, message: string, good: boolean): LogDraft => ({
    eventId: `expedition-${outcome}`,
    title,
    message,
    severity: good ? 'warning' : 'critical',
    category: 'expedition',
    origin: 'consequence',
  });

  // An empty-handed survivor needs time to recover before trying again.
  draft.trips.nextAllowedTick = draft.tick + 1;
  const logs = ((): LogDraft[] => {
    switch (outcome) {
      case 'cache':
        return [
          entry(
            'A sealed storeroom!',
            `Under a collapsed supermarket you found an intact storeroom, more than you can carry. You fill your pack: ${find('cache', true, true)}.`,
            true,
          ),
        ];
      case 'supplies':
        return [
          entry(
            'Supplies found',
            `Abandoned homes still had something to give. You bring back ${find('supplies', true, true)}.`,
            true,
          ),
        ];
      case 'scraps': {
        const food = trip.reason !== 'water';
        const water = trip.reason !== 'food';
        // (A voluntary trip brings back a bit of both.)
        return [
          entry(
            'A few scraps',
            `Hours of searching for a little: ${find('scraps', food, water)}. It will not last long.`,
            true,
          ),
        ];
      }
      case 'nothing':
        draft.trips.nextAllowedTick = draft.tick + cfg.retryAfterHours;
        return [
          entry(
            'Empty-handed',
            'Everything nearby has been looted or buried. You come back with nothing and must rest before trying again.',
            false,
          ),
        ];
      case 'injured': {
        const amount = rng.range(cfg.injury[0], cfg.injury[1]);
        const lost = injure(draft.human, amount, content.config);
        draft.trips.nextAllowedTick = draft.tick + cfg.retryAfterHours;
        return [
          entry(
            'Hurt in the ruins',
            `Rubble gave way under your feet. You limp back injured and empty-handed. Health −${String(lost)}.`,
            false,
          ),
        ];
      }
      case 'rescued':
        draft.status = 'rescued';
        return [
          entry(
            'Rescued!',
            'A rescue convoy spotted your signal fire. You are evacuated to a camp beyond the quake zone. You made it.',
            true,
          ),
        ];
      case 'killed':
        draft.human.health = 0;
        draft.human.alive = false;
        draft.human.causeOfDeath = 'an accident outside the shelter';
        return [
          entry(
            'Lost in the ruins',
            'An aftershock brought a wall down while you searched. You never made it back.',
            false,
          ),
        ];
    }
  })();
  // The reward of the optional video: a relief crate on the way back (unless the trip ended it all).
  const first = logs[0];
  if (trip.bonus && first && outcome !== 'rescued' && outcome !== 'killed') {
    first.message = `${first.message} ${openReliefCrate(draft, content, trip.departedTick, caps.potableWaterL)}`;
  }
  return logs;
}
