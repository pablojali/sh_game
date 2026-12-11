import type { ExpeditionObjective, ExpeditionOutcome } from '../types/config.types.ts';
import { injure } from './HumanEngine.ts';
import { inLockdown } from './lockdown.ts';
import { getTimeInfo } from './TimeEngine.ts';
import type {
  ExpeditionState,
  SimulationContent,
  SimulationState,
  TripPack,
  TripPlan,
  TripReport,
} from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import { hashRandom, type RandomGenerator } from './RandomGenerator.ts';
import { dropOnDay, rescueSweeps, sweepOnDay } from './RadioEngine.ts';
import { logTimestamp } from './selectors.ts';
import { deposit, getCapacities } from './ResourceEngine.ts';
import { findSalvage, openReliefCrate } from './salvage.ts';

/**
 * Trips outside.
 *
 * Nobody starves quietly underground: when food or drinking water runs out, the survivor has to
 * open the hatch and search the ruins. The player may also send them out, choosing how long (2,
 * 4 or 6 hours) and what for: food, water and useful things, or rescue signals. Every trip takes
 * 2 L of water and a food ration from the stores, carried in the 8 kg pack and all used up on the
 * way. The outcome is drawn from weighted odds (see config.expedition): a
 * supply cache, some supplies, scraps, nothing, an injury, a rescue team — or death. Weak
 * survivors are more likely to die; areas get picked over trip after trip; rescue becomes more
 * likely as the months pass; longer trips find more but face more danger.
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

/** The plan of a trip nobody chose (a forced one, or an old save): the usual length, for food. */
export function defaultPlan(content: SimulationContent): TripPlan {
  return { hours: content.config.expedition.durationHours, objective: 'supplies' };
}

/** A plan the player may choose: one of the offered lengths and a known objective. */
export function validPlan(plan: TripPlan, content: SimulationContent): boolean {
  const cfg = content.config.expedition;
  return cfg.durations.includes(plan.hours) && plan.objective in cfg.objectives;
}

/** How long this trip lasts, in hours. */
export function tripHours(trip: ExpeditionState): number {
  return trip.returnTick - trip.departedTick;
}

/** Weight of the trip's water and food, in kg (water: 1 kg per litre). */
export function packWeight(pack: TripPack, content: SimulationContent): number {
  return pack.waterL + pack.foodKcal / content.config.expedition.foodKcalPerKg;
}

/** The supplies every trip takes, as a pack. */
export function tripSupplies(content: SimulationContent): TripPack {
  const s = content.config.expedition.supplies;
  return { waterL: s.waterL, foodKcal: s.rationKcal };
}

/**
 * Back after the safe hour (`returnByHour`): the trip runs into the dark, and getting hurt or
 * killed is more likely (`lateRiskMultiplier`).
 */
export function lateDeparture(
  tick: number,
  content: SimulationContent,
  hours = content.config.expedition.durationHours,
): boolean {
  const cfg = content.config.expedition;
  return getTimeInfo(tick, content.scenario).hourOfDay + hours > cfg.returnByHour;
}

/**
 * What the shelter lacks for the trip's full supplies, or null if it has them. Never a reason to
 * stay in: the survivor takes what there is (even nothing) and goes.
 */
export function tripSuppliesShort(
  state: SimulationState,
  content: SimulationContent,
): string | null {
  const need = tripSupplies(content);
  const r = state.resources;
  const missing: string[] = [];
  if (r.potableWaterL < need.waterL)
    missing.push(
      `${String(need.waterL)} L of drinking water (the shelter has ${r.potableWaterL.toFixed(1)} L)`,
    );
  if (r.foodKcal < need.foodKcal)
    missing.push(
      `a ${need.foodKcal.toLocaleString('en-US')} kcal food ration (the shelter has ${Math.floor(r.foodKcal).toLocaleString('en-US')} kcal)`,
    );
  return missing.length > 0
    ? `Short of supplies: a full pack is ${missing.join(' and ')}. You will take what there is.`
    : null;
}

/** The shelter's water or food is gone (the "No water left" / "food store is empty" notices). */
export function outOfSupplies(state: SimulationState): boolean {
  return state.resources.potableWaterL < 0.5 || state.resources.foodKcal < 1;
}

/** Why the survivor cannot choose to go out right now, or null if they can. */
export function voluntaryTripBlocker(
  state: SimulationState,
  content: SimulationContent,
  asleepNow: boolean,
): string | null {
  if (state.status !== 'running') return 'The game is over.';
  if (state.expedition) return 'Already outside.';
  if (asleepNow) return 'It is the middle of the night.';
  // Out of water or food, staying in means dying: the rest after a bad trip gives way. (Nor does
  // the lockdown ever stop the player: it makes the trip all but fatal, see maybeReturn.)
  if (outOfSupplies(state)) return null;
  if (state.tick < state.trips.nextAllowedTick) return 'Too exhausted from the last trip.';
  // Short of food or water, staying in is no option: even a weak survivor may go out.
  if (
    state.human.energy < content.config.human.energy.minForMaintenance &&
    tripSuppliesShort(state, content) === null
  )
    return 'Too weak to go out.';
  return null;
}

/**
 * Opens the hatch: the trip's supplies leave the shelter's stores for the pack (as much as there
 * is, for a forced trip), and the clock starts. Mutates the draft.
 */
function depart(
  draft: SimulationState,
  content: SimulationContent,
  reason: ExpeditionState['reason'],
  plan: TripPlan,
): void {
  const need = tripSupplies(content);
  const r = draft.resources;
  const pack = {
    waterL: Math.max(0, Math.min(need.waterL, r.potableWaterL)),
    foodKcal: Math.max(0, Math.min(need.foodKcal, r.foodKcal)),
  };
  r.potableWaterL -= pack.waterL;
  r.foodKcal -= pack.foodKcal;
  draft.expedition = {
    reason,
    departedTick: draft.tick,
    returnTick: draft.tick + plan.hours,
    objective: plan.objective,
    pack,
    used: { waterL: 0, foodKcal: 0 },
    incidents: [],
    discoveries: [],
    ...(lateDeparture(draft.tick, content, plan.hours) ? { late: true } : {}),
    ...(inLockdown(draft.tick, content) ? { sealed: true } : {}),
  };
  draft.trips.count += 1;
}

const PURPOSE: Record<ExpeditionObjective, string> = {
  supplies: 'to search for food, water and anything useful',
  signals: 'to look for the rescue teams and leave signs that someone is down here',
};

/** Starts a trip the player chose. Assumes `voluntaryTripBlocker` returned null. */
export function departVoluntarily(
  draft: SimulationState,
  content: SimulationContent,
  plan: TripPlan = defaultPlan(content),
): LogDraft[] {
  depart(draft, content, 'voluntary', plan);
  const need = tripSupplies(content);
  const pack = draft.expedition?.pack ?? { waterL: 0, foodKcal: 0 };
  const water =
    pack.waterL >= need.waterL
      ? `${String(need.waterL)} L of water`
      : pack.waterL > 0
        ? `the last ${pack.waterL.toFixed(1)} L of water`
        : null;
  const food =
    pack.foodKcal >= need.foodKcal
      ? 'a food ration'
      : pack.foodKcal > 0
        ? 'the last scraps of food'
        : null;
  const packed =
    water || food
      ? `You pack ${[water, food].filter(Boolean).join(' and ')}`
      : 'With nothing to pack, you';
  return [
    {
      eventId: 'expedition-depart',
      title: 'Going outside',
      message: `${packed}${water || food ? ',' : ''} open the hatch and climb out into the ruins ${PURPOSE[plan.objective]}. Back in ${String(plan.hours)} hours — if all goes well.`,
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
  const plan = defaultPlan(content);
  depart(draft, content, reason, plan);
  const what = reason === 'both' ? 'food and water' : reason;
  return [
    {
      eventId: 'expedition-depart',
      title: 'Forced to go outside',
      message: `There is no ${what} left. You take what little there is, open the hatch and head into the ruins to search. Back in ${String(plan.hours)} hours — if all goes well.`,
      severity: 'critical',
      category: 'expedition',
      origin: 'consequence',
    },
  ];
}

const INCIDENTS = [
  'You cut your hand on broken glass',
  'You twisted an ankle on loose rubble',
  'A slab shifted and bruised your shoulder',
  'You fell through a rotten floor',
  'A pack of stray dogs chased you off',
];

/**
 * One hour outside: the survivor eats and drinks from the pack, may get a small injury, and (more
 * so on a signal trip) may come across signs of the rescue teams. Rolls are hashed by tick, so
 * the game's random stream is untouched. Mutates the draft; returns what was eaten and drunk.
 */
export function stepTrip(
  draft: SimulationState,
  content: SimulationContent,
): { kcal: number; waterL: number } {
  const trip = draft.expedition;
  if (!trip) return { kcal: 0, waterL: 0 };
  const cfg = content.config.expedition;
  const pack = trip.pack ?? { waterL: 0, foodKcal: 0 };
  const used = trip.used ?? { waterL: 0, foodKcal: 0 };
  // Spread over the hours left: everything packed is used up by the time the trip ends.
  const hoursLeft = Math.max(1, trip.returnTick - draft.tick);
  const waterL = pack.waterL / hoursLeft;
  const kcal = pack.foodKcal / hoursLeft;
  trip.pack = { waterL: pack.waterL - waterL, foodKcal: pack.foodKcal - kcal };
  trip.used = { waterL: used.waterL + waterL, foodKcal: used.foodKcal + kcal };

  if (hashRandom(draft.seed, 'trip-incident', draft.tick) < cfg.incidents.chancePerHour) {
    const [lo, hi] = cfg.incidents.injury;
    const roll = hashRandom(draft.seed, 'trip-incident-size', draft.tick);
    const lost = injure(draft.human, lo + (hi - lo) * roll, content.config);
    const what =
      INCIDENTS[
        Math.floor(hashRandom(draft.seed, 'trip-incident-kind', draft.tick) * INCIDENTS.length)
      ] ?? INCIDENTS[0];
    trip.incidents = [...(trip.incidents ?? []), `${String(what)} (health −${String(lost)})`];
  }

  const objective = cfg.objectives[trip.objective ?? 'supplies'];
  const already = (trip.discoveries ?? []).length > 0;
  if (!already && hashRandom(draft.seed, 'trip-evidence', draft.tick) < objective.evidencePerHour) {
    trip.discoveries = [...(trip.discoveries ?? []), evidence(draft, content)];
  }
  return { kcal, waterL };
}

/**
 * Signs of the rescue teams: the next sweep nobody told the survivor about is learned (it shows
 * on the radio panel), or only old traces if there is none.
 */
function evidence(draft: SimulationState, content: SimulationContent): string {
  const day = Math.floor(draft.tick / 24);
  const known = draft.radio.knownSweeps;
  const next = rescueSweeps(draft.seed, content).find(
    (w) => w.toDay >= day && !known.some((k) => k.fromDay === w.fromDay),
  );
  if (!next)
    return 'Old tyre tracks and a burnt-out flare: a rescue team came through here, some time ago.';
  draft.radio = { ...draft.radio, knownSweeps: [...known, next] };
  const from = logTimestamp(next.fromDay * 24, content).date;
  return next.fromDay <= day
    ? 'Fresh tyre tracks and a painted army marker: a rescue team is searching this district right now.'
    : `A painted army marker on a wall: "Sweep ${from}". A rescue team will search this district then.`;
}

/** Outcome weights for the current state (exported for tests and the docs). */
export function outcomeWeights(
  draft: SimulationState,
  content: SimulationContent,
): Record<ExpeditionOutcome, number> {
  const cfg = content.config.expedition;
  const trip = draft.expedition;
  const depletion = (1 - cfg.depletionPerTrip) ** Math.max(0, draft.trips.count - 1);
  const day = draft.tick / 24;
  const w = { ...cfg.weights };
  w.cache *= depletion;
  w.supplies *= depletion;
  w.scraps *= depletion;
  w.rescued += cfg.rescuePerDay * day;
  w.killed += cfg.deathPerMissingHealth * (100 - draft.human.health);
  w.injured += draft.human.injury / 10 + (100 - draft.human.physicalCondition) / 20;
  // What the survivor went out for shifts the odds.
  const objective = cfg.objectives[trip?.objective ?? 'supplies'];
  for (const o of OUTCOMES) w[o] *= objective.outcomes[o];
  // How long: more ground covered finds more, but less than in proportion; the dangers (and the
  // chance of being seen by a rescue team) grow with every hour out there.
  const share = (trip ? tripHours(trip) : cfg.durationHours) / cfg.referenceHours;
  const reach = share ** 0.6;
  w.cache *= reach;
  w.supplies *= reach;
  w.scraps *= reach;
  w.injured *= share;
  w.killed *= share;
  w.rescued *= share;
  // Signals left on earlier trips: someone may already be looking for this place.
  const signals = Math.min(draft.trips.signals ?? 0, cfg.signals.maxSignals);
  w.rescued += cfg.signals.rescueWeightPerSignal * signals * share;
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
  if (trip?.late) {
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

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Finishes the trip if this is its last hour. Mutates the draft. */
export function maybeReturn(
  draft: SimulationState,
  content: SimulationContent,
  rng: RandomGenerator,
): LogDraft[] {
  const trip = draft.expedition;
  if (!trip || draft.tick + 1 < trip.returnTick) return [];
  const cfg = content.config.expedition;
  // Before the lockdown ends, outside is not survivable unharmed: hurt badly, or killed.
  const outcome = trip.sealed
    ? rng.next() < cfg.lockdownTrip.deathChance
      ? 'killed'
      : 'injured'
    : drawOutcome(outcomeWeights(draft, content), rng);
  draft.expedition = null;

  const hours = tripHours(trip);
  const objectiveId = trip.objective ?? 'supplies';
  const objective = cfg.objectives[objectiveId];
  const found: TripReport['found'] = [];
  const discoveries = [...(trip.discoveries ?? [])];

  const caps = getCapacities(draft.shelter.equipment, content, draft.shelter.salvage);
  const r = draft.resources;
  // Whatever is out there, the survivor brings back only what fits in the pack (`carryKg`),
  // weighted towards what the shelter ran out of. A longer search
  // fills it more, a short one less.
  const find = (kind: 'cache' | 'supplies' | 'scraps', food: boolean, water: boolean) => {
    const range = cfg.findLoad[kind];
    // (The trip's supplies are used up by now: the whole pack is free.)
    const room = cfg.carryKg;
    const fill = rng.range(range[0], range[1]) * Math.sqrt(hours / cfg.referenceHours);
    const load = room * Math.min(1, fill);
    // Equipment found on the way goes in the pack first and leaves less room for supplies.
    const item = findSalvage(draft, content, rng, kind, load, objective);
    if (item) found.push({ label: item.name, kg: item.kg });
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
    const foodKg = round1(kg * (1 - waterShare));
    const kcal = Math.round(foodKg * cfg.foodKcalPerKg);
    const liters = deposit(r, 'potableWaterL', round1(kg * waterShare), caps.potableWaterL);
    r.foodKcal += kcal;
    if (kcal > 0) found.push({ label: `Food (${kcal.toLocaleString('en-US')} kcal)`, kg: foodKg });
    if (liters > 0) found.push({ label: `Drinking water (${liters.toFixed(1)} L)`, kg: liters });
    const parts = [
      kcal > 0 ? `food (${kcal.toLocaleString('en-US')} kcal)` : '',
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
        const amount = trip.sealed
          ? cfg.lockdownTrip.healthLoss / content.config.human.injury.healthLossPerPoint
          : rng.range(cfg.injury[0], cfg.injury[1]);
        const lost = injure(draft.human, amount, content.config);
        draft.trips.nextAllowedTick = draft.tick + cfg.retryAfterHours;
        if (trip.sealed)
          return [
            entry(
              'Too soon',
              `The ruins were still shifting. A collapse caught you and you crawled back badly hurt, with nothing. Health −${String(lost)}.`,
              false,
            ),
          ];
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
  const home = outcome !== 'rescued' && outcome !== 'killed';
  // The reward of the optional video: a relief crate on the way back (unless the trip ended it all).
  const first = logs[0];
  let crate = '';
  if (trip.bonus && first && home) {
    crate = openReliefCrate(draft, content, trip.departedTick, caps.potableWaterL);
    first.message = `${first.message} ${crate}`;
    discoveries.push(crate);
  }
  // A signal trip leaves marks behind (arrows, SOS in rubble, a flag on the hatch).
  let signals = draft.trips.signals ?? 0;
  if (objectiveId === 'signals' && home) {
    signals = Math.min(cfg.signals.maxSignals, round1(signals + hours / cfg.referenceHours));
    draft.trips.signals = signals;
    discoveries.push(
      `You left signals for the rescue teams: SOS in the rubble, arrows to the hatch (${signals.toFixed(1)} of ${String(cfg.signals.maxSignals)}).`,
    );
  }
  // The log (and so the journal) tells the whole trip: mishaps, signs of rescue, signals left.
  const incidents = [...(trip.incidents ?? [])];
  if (first) {
    const extra = [
      incidents.length > 0
        ? `On the way: ${incidents.map((m) => m.charAt(0).toLowerCase() + m.slice(1)).join('; ')}.`
        : '',
      ...discoveries.filter((d) => d !== crate),
    ].filter(Boolean);
    if (extra.length > 0) first.message = `${first.message} ${extra.join(' ')}`;
  }
  draft.trips.last = {
    objective: objectiveId,
    reason: trip.reason,
    outcome,
    departedTick: trip.departedTick,
    hours,
    found: home ? found : [],
    consumed: trip.used ?? { waterL: 0, foodKcal: 0 },
    packKg: home ? round1(found.reduce((sum, f) => sum + f.kg, 0)) : 0,
    capacityKg: cfg.carryKg,
    incidents,
    discoveries,
    signals,
    health: Math.round(draft.human.health),
    energy: Math.round(draft.human.energy),
    fatigue: Math.round(draft.human.fatigue),
  };
  return logs;
}
