import { say, tell } from './text.ts';
import { stepStress, strainOf } from './StressEngine.ts';
import type { EquipmentId } from '../types/shelter.types.ts';
import type {
  AdvanceResult,
  DailyDecisions,
  GameStatus,
  Gender,
  SimulationContent,
  SimulationState,
  TripPlan,
} from '../types/simulation.types.ts';
import { getDisasterModule } from './DisasterRegistry.ts';
import {
  createEquipmentState,
  equipmentDefinition,
  isEquipmentId,
  purchasedParam,
} from './equipment.ts';
import {
  departVoluntarily,
  maybeDepart,
  maybeReturn,
  stepTrip,
  validPlan,
  defaultPlan,
  voluntaryTripBlocker,
} from './ExpeditionEngine.ts';
import { stepRadio } from './RadioEngine.ts';
import { stepComms, transmit } from './RadioComms.ts';
import { checkThresholds, rollEvents } from './EventEngine.ts';
import {
  applyManualCare,
  applyMedicalCare,
  medicalBlocker,
  canWork,
  createInitialHuman,
  effectiveActivity,
  resolveIllness,
  stepHuman,
} from './HumanEngine.ts';
import { maybeWriteJournal, newJournal, suppliesPage } from './journal.ts';
import { lockdownDays } from './lockdown.ts';
import { appendLog, type LogDraft } from './log.ts';
import { crank, crankBlocker, drainLantern } from './salvage.ts';
import { summarizeSelection, withIncluded } from './PreparationEngine.ts';
import { initialStreamState, normalizeSeed, RandomGenerator } from './RandomGenerator.ts';
import {
  clampResources,
  collectRain,
  drinkWater,
  eatFood,
  getCapacities,
} from './ResourceEngine.ts';
import {
  applyStructuralDecay,
  applyWear,
  computeWeather,
  maintainableEquipment,
  outsideTemperature,
  performMaintenance,
  runPowerSystem,
  updateEnvironment,
} from './ShelterEngine.ts';
import {
  getTimeInfo,
  hoursUntilNextDay,
  isSleepHour,
  sleepHours,
  totalTicks,
} from './TimeEngine.ts';
import { validateContent } from './validateContent.ts';

/**
 * SimulationEngine — the single entry point the UI talks to.
 *
 * Public functions are pure: they take a state and return a new one. Internally each call
 * clones the state once and the sub-engines mutate that private draft hour by hour.
 *
 * Hour order (fixed, so results are reproducible):
 *  1. day rollover (weather, slow decay)   5. rain collection
 *  2. disaster hazards (aftershocks)       6. meals and drinking (or a trip outside)
 *  3. random events                        7. maintenance work
 *  4. electricity                          8. indoor environment
 *                                          9. physiology, medical care, wear, notices
 */

export const SAVE_SCHEMA_VERSION = 2;

export interface NewGameOptions {
  seed: number;
  purchased: readonly EquipmentId[];
  budget?: number;
  /** The survivor (default: a man). Changes no rule, only who the story is about. */
  gender?: Gender;
}

export function createGame(options: NewGameOptions, content: SimulationContent): SimulationState {
  validateContent(content);
  const { scenario, config } = content;
  const budget = options.budget ?? scenario.defaultBudget;
  const selection = summarizeSelection(withIncluded(options.purchased, content), content, budget);
  if (!selection.valid) throw new Error(selection.errors.join(' '));

  const seed = normalizeSeed(options.seed);
  const purchased = selection.items.map((item) => item.id);
  const equipment = createEquipmentState(purchased);
  const base = scenario.baseShelter;
  const param = (id: EquipmentId, key: string) =>
    purchased.includes(id) ? (equipmentDefinition(id, content).params[key] ?? 0) : 0;
  const capacities = getCapacities(equipment, content);
  const time = getTimeInfo(0, scenario);

  const draft: SimulationState = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scenarioId: scenario.id,
    seed,
    rngState: initialStreamState(seed),
    tick: 0,
    status: 'running',
    // What the player bought: the radio every shelter has is not part of it.
    setup: {
      initialBudget: budget,
      spent: selection.spent,
      purchased: selection.items.filter((d) => !d.included).map((d) => d.id),
    },
    human: createInitialHuman(config),
    shelter: {
      temperatureC: base.temperatureC,
      humidity: base.humidity,
      airQuality: base.airQuality,
      structural: 100,
      equipment,
      seepage: 0,
      generatorRunning: false,
      power: {
        solarW: 0,
        generatorW: 0,
        demandW: 0,
        suppliedW: 0,
        status: 'normal',
        loads: { lights: 1, essentials: 1, ventilation: 1, heating: 1 },
      },
    },
    resources: {
      foodKcal: base.foodKcal + purchasedParam(purchased, 'kcal', content),
      potableWaterL: base.potableWaterL + purchasedParam(purchased, 'liters', content),
      batteryWh: capacities.batteryWh * base.batteryChargeFraction,
      medicalUnits: base.medicalUnits + param('medicalSupplies', 'units'),
      fuelL: base.fuelL + param('backupGenerator', 'includedFuelL'),
    },
    decisions: { ...config.defaultDecisions },
    decisionHistory: [{ tick: 0, decisions: { ...config.defaultDecisions } }],
    weather: computeWeather(seed, time, scenario),
    events: [],
    nextEventSeq: 1,
    eventCooldowns: {},
    randomEventsToday: [0, 0],
    notices: {},
    expedition: null,
    radio: { knownSweeps: [], knownDrops: [], messagesHeard: 0, reportsHeard: 0 },
    trips: { count: 0, nextAllowedTick: 0 },
    disaster: { aftershocks: 0, lastAftershockTick: null },
    character: { gender: options.gender === 'female' ? 'female' : 'male' },
  };

  const rng = new RandomGenerator(draft.rngState);
  const logs = getDisasterModule(scenario.disasterType).applyInitialImpact(draft, content, rng);
  logs.push({
    eventId: 'shelter-sealed',
    title: say('log.sealedTitle'),
    message: say('log.sealed', { days: scenario.durationDays }),
    severity: 'info',
    category: 'milestone',
    origin: 'disaster',
  });
  draft.rngState = rng.state;
  clampResources(draft, content);
  appendLog(draft, logs, config.events.logLimit);
  draft.journal = newJournal(draft);
  draft.journal.entries.push(suppliesPage(draft, content));
  return draft;
}

// ---------------------------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------------------------

/** Keeps only valid values; anything invalid falls back to the current decision. */
export function sanitizeDecisions(
  requested: Partial<DailyDecisions>,
  state: SimulationState,
  content: SimulationContent,
): DailyDecisions {
  const opts = content.config.decisionOptions;
  const current = state.decisions;
  const pick = <K extends keyof typeof opts>(
    key: K,
    value: unknown,
    fallback: DailyDecisions[K],
  ) =>
    (opts[key] as { value: unknown }[]).some((o) => o.value === value)
      ? (value as DailyDecisions[K])
      : fallback;

  const target = requested.maintenanceTarget;
  const validTarget =
    target === 'none' ||
    target === 'structure' ||
    (target !== undefined &&
      isEquipmentId(target) &&
      maintainableEquipment(state, content).includes(target));

  return {
    foodRation: pick('foodRation', requested.foodRation, current.foodRation),
    waterRationL: pick('waterRationL', requested.waterRationL, current.waterRationL),
    activity: pick('activity', requested.activity, current.activity),
    sleep: pick('sleep', requested.sleep, current.sleep),
    heating: pick('heating', requested.heating, current.heating),
    ventilation: pick('ventilation', requested.ventilation, current.ventilation),
    maintenanceTarget: validTarget ? target : current.maintenanceTarget,
    lantern: typeof requested.lantern === 'boolean' ? requested.lantern : current.lantern !== false,
  };
}

/**
 * Sets the player's standing orders. They take effect from the next simulated hour, i.e. before
 * any of the hours they affect are processed, and are recorded for replay.
 */
export function setDecisions(
  state: SimulationState,
  requested: Partial<DailyDecisions>,
  content: SimulationContent,
): SimulationState {
  if (state.status !== 'running') return state;
  const decisions = sanitizeDecisions(requested, state, content);
  const previous = state.decisionHistory.find((record) => record.tick === state.tick);
  const history = state.decisionHistory.filter((record) => record.tick !== state.tick);
  const record = { ...previous, tick: state.tick, decisions };
  return { ...state, decisions, decisionHistory: [...history, record] };
}

// ---------------------------------------------------------------------------------------------
// Going outside by choice
// ---------------------------------------------------------------------------------------------

/** Why the player cannot send the survivor outside now (null = allowed). */
export function goOutsideBlocker(
  state: SimulationState,
  content: SimulationContent,
): string | null {
  const hour = getTimeInfo(state.tick, content.scenario).hourOfDay;
  return voluntaryTripBlocker(
    state,
    content,
    isSleepHour(hour, state.decisions.sleep, content.config),
  );
}

/**
 * Sends the survivor outside from the next hour (e.g. to meet a rescue team announced on the
 * radio), for the chosen length and objective; the trip's supplies leave the stores. Recorded in
 * the decision history so replays stay exact. Unchanged state if not allowed.
 */
export function goOutside(
  state: SimulationState,
  content: SimulationContent,
  plan: TripPlan = defaultPlan(content),
): SimulationState {
  if (goOutsideBlocker(state, content) || !validPlan(plan, content)) return state;
  const draft = structuredClone(state);
  appendLog(draft, departVoluntarily(draft, content, plan), content.config.events.logLimit);
  const previous = draft.decisionHistory.find((record) => record.tick === draft.tick);
  draft.decisionHistory = [
    ...draft.decisionHistory.filter((record) => record.tick !== draft.tick),
    {
      ...previous,
      tick: draft.tick,
      decisions: { ...draft.decisions },
      goOutside: {
        hours: plan.hours,
        objective: plan.objective,
        ...(plan.sector ? { sector: plan.sector } : {}),
        ...(plan.spot ? { spot: plan.spot } : {}),
      },
    },
  ];
  return draft;
}

/**
 * The player uses a medical unit now. Recorded in the decision history for replays.
 * Unchanged state if not allowed (see `medicalBlocker`).
 */
export function takeMedicalUnit(
  state: SimulationState,
  content: SimulationContent,
): SimulationState {
  if (medicalBlocker(state, content)) return state;
  const draft = structuredClone(state);
  appendLog(draft, [applyManualCare(draft, content)], content.config.events.logLimit);
  const previous = draft.decisionHistory.find((record) => record.tick === draft.tick);
  draft.decisionHistory = [
    ...draft.decisionHistory.filter((record) => record.tick !== draft.tick),
    {
      ...previous,
      tick: draft.tick,
      decisions: { ...draft.decisions },
      useMedical: (previous?.useMedical ?? 0) + 1,
    },
  ];
  return draft;
}

/**
 * The player cranks the lantern back to full now. Recorded in the decision history for replays.
 * Unchanged state if not allowed (see `crankBlocker`).
 */
export function crankLantern(state: SimulationState, content: SimulationContent): SimulationState {
  if (crankBlocker(state, content)) return state;
  const draft = structuredClone(state);
  crank(draft, content);
  const previous = draft.decisionHistory.find((record) => record.tick === draft.tick);
  draft.decisionHistory = [
    ...draft.decisionHistory.filter((record) => record.tick !== draft.tick),
    { ...previous, tick: draft.tick, decisions: { ...draft.decisions }, crankLantern: true },
  ];
  return draft;
}

/** Why the trip's relief crate cannot be claimed now, or null if it can. */
export function tripBonusBlocker(state: SimulationState): string | null {
  if (state.status !== 'running') return say('log.gameOver');
  if (!state.expedition) return say('log.nobodyOutside');
  if (state.expedition.bonus) return say('log.crateAlready');
  return null;
}

/**
 * The player watched the optional video during a trip: a relief crate waits on the way back.
 * Recorded in the decision history for replays. Unchanged state if not allowed.
 */
export function claimTripBonus(state: SimulationState): SimulationState {
  if (tripBonusBlocker(state) || !state.expedition) return state;
  const draft = structuredClone(state);
  draft.expedition = { ...state.expedition, bonus: true };
  const previous = draft.decisionHistory.find((record) => record.tick === draft.tick);
  draft.decisionHistory = [
    ...draft.decisionHistory.filter((record) => record.tick !== draft.tick),
    { ...previous, tick: draft.tick, decisions: { ...draft.decisions }, tripBonus: true },
  ];
  return draft;
}

// ---------------------------------------------------------------------------------------------
// Time advancement
// ---------------------------------------------------------------------------------------------

/** Simulates exactly one hour on a private draft. */
function simulateHour(draft: SimulationState, content: SimulationContent): void {
  if (draft.status !== 'running') return;
  const { scenario, config } = content;
  const time = getTimeInfo(draft.tick, scenario);
  const rng = new RandomGenerator(draft.rngState);
  const logs: LogDraft[] = [];
  const res = draft.resources;
  const human = draft.human;
  const decisions = draft.decisions;
  const wasAsleep = human.asleep;

  // 1. Day rollover.
  if (time.isDayStart) {
    draft.weather = computeWeather(draft.seed, time, scenario);
    if (draft.tick > 0) applyStructuralDecay(draft, content);
  }

  // 2–3. Hazards and random events.
  logs.push(...getDisasterModule(scenario.disasterType).stepHour(draft, content, rng, time));
  logs.push(...rollEvents(draft, content, rng, time));

  // Occupant's plan for this hour. With food or water gone, the survivor has to go outside.
  const sleepHour = isSleepHour(time.hourOfDay, decisions.sleep, config);
  if (lockdownDays(content) > 0 && draft.tick + 1 === lockdownDays(content) * 24)
    logs.push({
      eventId: 'lockdown-over',
      title: say('log.hatchOpenTitle'),
      message: say('log.hatchOpen'),
      severity: 'warning',
      category: 'milestone',
      origin: 'threshold',
    });
  logs.push(...maybeDepart(draft, content, !sleepHour));
  const away = draft.expedition !== null;
  const asleep = sleepHour && !away;
  human.asleep = asleep;
  const activity = away ? 'moderate' : effectiveActivity(human, decisions.activity, config);
  const working =
    !asleep &&
    !away &&
    decisions.maintenanceTarget !== 'none' &&
    config.schedule.maintenanceHours.includes(time.hourOfDay) &&
    canWork(human, config);

  // 4–5. Electricity and rain.
  runPowerSystem(draft, content, time, !away, !away && !asleep);
  collectRain(draft, content);
  logs.push(...stepRadio(draft, content, time));
  // Answers to the survivor's calls (after the broadcast, which keeps its hour).
  logs.push(...stepComms(draft, content, time));

  // 6. Meals and drinking (spread over waking hours, only at home).
  const meals = config.schedule.mealHours;
  const kcalEaten =
    !asleep && !away && meals.includes(time.hourOfDay)
      ? eatFood(
          res,
          (decisions.foodRation * config.human.nutrition.fullRationKcalPerDay) / meals.length,
        )
      : 0;
  const awakeHours = 24 - sleepHours(decisions.sleep, config);
  const waterAtHome = asleep || away ? 0 : drinkWater(res, decisions.waterRationL / awakeHours);
  // Outside, the survivor lives off the pack.
  const fromPack = away ? stepTrip(draft, content) : null;
  const ate = (fromPack?.kcal ?? 0) + kcalEaten;
  const waterDrunkL = (fromPack?.waterL ?? 0) + waterAtHome;

  // 7. Maintenance.
  if (working) logs.push(...performMaintenance(draft, content, human));

  // 8. Environment.
  updateEnvironment(
    draft,
    content,
    time,
    away ? 'away' : asleep ? 'asleep' : working ? 'moderate' : activity,
  );

  // 9. Physiology, care, wear and notices.
  stepHuman(
    human,
    {
      asleep,
      working,
      activity,
      kcalEaten: ate,
      waterDrunkL,
      shelterTemperatureC: away
        ? outsideTemperature(draft.weather, time.hourOfDay, scenario)
        : draft.shelter.temperatureC,
      airQuality: away ? 90 : draft.shelter.airQuality,
      tick: draft.tick,
      strain: strainOf(draft),
    },
    content,
  );
  logs.push(...resolveIllness(human));
  logs.push(...applyMedicalCare(draft, content));
  logs.push(...applyWear(draft, content));
  logs.push(...drainLantern(draft, content));
  if (away && human.alive) logs.push(...maybeReturn(draft, content, rng));
  clampResources(draft, content);
  logs.push(...checkThresholds(draft, content, time));
  // The mind: this hour's moments and conditions move the stress share of Fatigue.
  stepStress(draft, content, logs, { awakeAtHome: !asleep && !away, asleep });

  // End conditions.
  if (!human.alive) {
    draft.status = 'deceased';
    logs.push({
      eventId: 'death',
      title: say('log.deathTitle'),
      message: say('log.death', {
        day: time.dayNumber,
        cause: human.causeOfDeath ?? say('log.causeDeterioration'),
      }),
      severity: 'critical',
      category: 'health',
      origin: 'consequence',
    });
  } else if ((draft.status as GameStatus) === 'rescued') {
    draft.expedition = null;
  } else if (draft.tick + 1 >= totalTicks(scenario)) {
    draft.status = 'survived';
    logs.push({
      eventId: 'survived',
      title: tell(content.story, 'log', 'survivedTitle'),
      message: tell(content.story, 'log', 'survived', { days: scenario.durationDays }),
      severity: 'info',
      category: 'milestone',
      origin: 'consequence',
      speaker: content.radio.voices.rescue,
    });
  }

  draft.rngState = rng.state;
  appendLog(draft, logs, config.events.logLimit);
  // Lying down to sleep on every third day: a page of the journal, from this period's log.
  maybeWriteJournal(draft, content, time, wasAsleep);
  draft.tick += 1;
}

export interface AdvanceOptions {
  /** Stop after an hour that logged a critical event or a trip outside, or wrote a journal page. */
  stopOnCritical?: boolean;
}

/** Advances up to `hours` hours. Stops early on game over (and optionally on critical events). */
export function advance(
  state: SimulationState,
  hours: number,
  content: SimulationContent,
  options: AdvanceOptions = {},
): AdvanceResult {
  if (state.status !== 'running' || hours <= 0) {
    return {
      state,
      hoursProcessed: 0,
      interruptedBy: state.status !== 'running' ? 'game-over' : null,
    };
  }
  const draft = structuredClone(state);
  let processed = 0;
  let interruptedBy: AdvanceResult['interruptedBy'] = null;

  while (processed < hours) {
    const seqBefore = draft.nextEventSeq;
    const pagesBefore = draft.journal?.entries.length ?? 0;
    simulateHour(draft, content);
    processed += 1;
    if (draft.status !== 'running') {
      interruptedBy = 'game-over';
      break;
    }
    if (options.stopOnCritical && (draft.journal?.entries.length ?? 0) > pagesBefore) {
      interruptedBy = 'journal';
      break;
    }
    if (
      options.stopOnCritical &&
      draft.events.some(
        (e) => e.seq >= seqBefore && (e.severity === 'critical' || e.category === 'expedition'),
      )
    ) {
      interruptedBy = 'critical-event';
      break;
    }
  }
  return { state: draft, hoursProcessed: processed, interruptedBy };
}

export function advanceHour(
  state: SimulationState,
  content: SimulationContent,
  options?: AdvanceOptions,
): AdvanceResult {
  return advance(state, 1, content, options);
}

/** Advances to the start of the next survival day. */
export function advanceDay(
  state: SimulationState,
  content: SimulationContent,
  options?: AdvanceOptions,
): AdvanceResult {
  return advance(state, hoursUntilNextDay(state.tick), content, options);
}

/**
 * Rebuilds a game from its seed, setup and decision history up to `untilTick`.
 * Used to verify reproducibility and to debug reported games.
 */
export function replay(
  options: NewGameOptions,
  history: SimulationState['decisionHistory'],
  untilTick: number,
  content: SimulationContent,
): SimulationState {
  let state = createGame(options, content);
  const byTick = new Map(history.map((record) => [record.tick, record]));
  while (state.tick < untilTick && state.status === 'running') {
    const record = byTick.get(state.tick);
    if (record) state = setDecisions(state, record.decisions, content);
    // Before going out: a lantern can only be cranked at home.
    if (record?.crankLantern) state = crankLantern(state, content);
    if (record?.goOutside)
      state = goOutside(
        state,
        content,
        record.goOutside === true ? defaultPlan(content) : record.goOutside,
      );
    for (let i = 0; i < (record?.useMedical ?? 0); i++) state = takeMedicalUnit(state, content);
    if (record?.tripBonus) state = claimTripBonus(state);
    for (const sent of record?.transmit ?? []) state = transmit(state, content, sent);
    const next = byTick.keys();
    // Advance until the next recorded decision (or the target tick) in one batch.
    let stop = untilTick;
    for (const t of next) if (t > state.tick && t < stop) stop = t;
    state = advance(state, stop - state.tick, content).state;
  }
  return state;
}
