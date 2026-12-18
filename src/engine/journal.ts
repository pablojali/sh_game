import type { EventLogEntry, RadioKind, RescueSign } from '../types/event.types.ts';
import { withIncluded } from './PreparationEngine.ts';
import {
  JOURNAL_MOODS,
  type JournalBaseline,
  type JournalCondition,
  type JournalEnding,
  type JournalEntry,
  type JournalMoment,
  type JournalMood,
  type JournalState,
} from '../types/journal.types.ts';
import type { SimulationContent, SimulationState } from '../types/simulation.types.ts';
import { lockdownDays } from './lockdown.ts';
import { radioKind } from './radioKind.ts';
import { hashRandom } from './RandomGenerator.ts';
import { withArticle } from './salvage.ts';
import { calendarDate, resourceView } from './selectors.ts';
import { stressConfig, strainOf, stressOf } from './StressEngine.ts';
import { capitalize, list, midSentence, num, tell, type TextParams } from './text.ts';
import { getTimeInfo, type TimeInfo } from './TimeEngine.ts';

/**
 * The personal journal. Every third survival day, as the survivor lies down to sleep, a page is
 * written from what actually happened since the last one: the event log of the period and the
 * survivor's state. Pure and deterministic (wording is picked by hashes of the seed), so a page
 * never changes and is written exactly once: the period bounds live in the saved state.
 *
 * The page is first-person, in the language of the game when it is written (`narrative.*`
 * texts), with no gendered words for the narrator, so it reads the same for any character. The
 * wording picked never depends on the language. The player's mood and reflection are the only parts they edit.
 */

export const JOURNAL_DAYS = 3;
/** Longest reflection kept, in characters. */
export const REFLECTION_MAX = 1000;

function baselineOf(state: SimulationState): JournalBaseline {
  return {
    health: state.human.health,
    foodKcal: state.resources.foodKcal,
    potableWaterL: state.resources.potableWaterL,
    trips: state.trips.count,
    structural: state.shelter.structural,
    strain: strainOf(state),
  };
}

/** First period: from `tick`; its page is written on the third day (counted from day `day`). */
function startJournal(state: SimulationState, tick: number, day: number): JournalState {
  return {
    entries: [],
    sinceTick: tick,
    fromDay: day,
    // On the calendar: days 3, 6, 9… (an older save joins at the next one).
    dueDay: Math.ceil((day + 1) / JOURNAL_DAYS) * JOURNAL_DAYS - 1,
    baseline: baselineOf(state),
  };
}

export function newJournal(state: SimulationState): JournalState {
  return startJournal(state, 0, 0);
}

/** Id of the first page of a new game: the stocktaking. */
export const SUPPLIES_PAGE_ID = 'journal-supplies';

/**
 * The first page, written as the shelter is sealed: the survivor counts what there is, how long
 * the food and water last eating little or well, and what is installed. Not one of the regular
 * three-day pages (their numbering and wording leave it out).
 */
export function suppliesPage(state: SimulationState, content: SimulationContent): JournalEntry {
  story = content.story;
  const { config } = content;
  const res = state.resources;
  const values = (k: 'foodRation' | 'waterRationL') =>
    config.decisionOptions[k].map((o) => Number(o.value));
  const perDay = config.human.nutrition.fullRationKcalPerDay;
  const eatLittle = Math.min(...values('foodRation'));
  const eatWell = Math.max(...values('foodRation'));
  const drinkLittle = Math.min(...values('waterRationL'));
  const drinkWell = config.defaultDecisions.waterRationL;
  const days = (stock: number, daily: number) => count(Math.floor(stock / daily));
  const liters = (l: number) => num(l, Number.isInteger(l) ? 0 : 1);

  // Medical supplies have their own line; provisions are in the food and water.
  const installed = withIncluded(state.setup.purchased, content)
    .map((id) => content.catalog.find((d) => d.id === id))
    .filter((d) => d && !d.group && d.id !== 'medicalSupplies')
    .map((d) => midSentence(d?.name ?? ''));
  const kit = [
    n('suppliesBattery', { kwh: num(res.batteryWh / 1000, 1) }),
    installed.length > 0 ? n('suppliesInstalled', { list: list(installed) }) : n('suppliesBasics'),
    state.setup.purchased.includes('backupGenerator')
      ? n('suppliesFuel', { liters: liters(res.fuelL) })
      : '',
    res.medicalUnits > 0 ? n('suppliesMedical', { count: count(res.medicalUnits) }) : '',
  ];
  const time = getTimeInfo(state.tick, content.scenario);
  return {
    id: SUPPLIES_PAGE_ID,
    kind: 'supplies',
    period: 0,
    fromDay: 1,
    toDay: 1,
    date: `${String(time.year)}-${pad(time.month)}-${pad(time.day)}`,
    fromTick: state.tick,
    toTick: state.tick,
    createdTick: state.tick,
    title: n('suppliesTitle'),
    paragraphs: [
      n('suppliesOpen'),
      n('suppliesFood', {
        kcal: num(Math.round(res.foodKcal / 100) * 100),
        little: days(res.foodKcal, perDay * eatLittle),
        well: days(res.foodKcal, perDay * eatWell),
      }),
      n('suppliesWater', {
        liters: num(Math.round(res.potableWaterL)),
        little: days(res.potableWaterL, drinkLittle),
        littleL: liters(drinkLittle),
        well: days(res.potableWaterL, drinkWell),
        wellL: liters(drinkWell),
      }),
      join(kit),
      n('suppliesClose', { days: count(content.scenario.durationDays) }),
    ],
    moments: [],
    condition: 'steady',
    mood: null,
    reflection: '',
    editedAt: null,
  };
}

/** The journal of a game; saves from before the journal have none yet (an empty one). */
export function journalOf(state: SimulationState): JournalState {
  return state.journal ?? startJournal(state, state.tick, Math.floor(state.tick / 24));
}

export function journalEntries(state: SimulationState): JournalEntry[] {
  return state.journal?.entries ?? [];
}

/**
 * Called at the end of every simulated hour with whether the survivor was asleep before it.
 * Writes the page when sleep begins on (or after) the due day. Returns the new entry, if any.
 */
export function maybeWriteJournal(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  wasAsleep: boolean,
): JournalEntry | null {
  draft.journal ??= startJournal(draft, draft.tick, time.dayIndex);
  const journal = draft.journal;
  if (journal.entries.at(-1)?.ending) return null;
  // The story ended this hour (out of the shelter alive): the last page.
  if (draft.status === 'survived' || draft.status === 'rescued')
    return writeLastPage(draft, content, time, draft.status);
  const fellAsleep = draft.human.asleep && !wasAsleep;
  if (!fellAsleep || draft.status !== 'running' || time.dayIndex < journal.dueDay) return null;
  const entry = composeEntry(draft, content, time, journal);
  journal.entries.push(entry);
  journal.sinceTick = draft.tick + 1;
  journal.fromDay = time.dayIndex + 1;
  while (journal.dueDay <= time.dayIndex) journal.dueDay += JOURNAL_DAYS;
  journal.baseline = baselineOf(draft);
  return entry;
}

function writeLastPage(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  ending: JournalEnding,
): JournalEntry {
  const journal = (draft.journal ??= startJournal(draft, draft.tick, time.dayIndex));
  const entry = composeEntry(draft, content, time, journal, ending);
  journal.entries.push(entry);
  journal.sinceTick = draft.tick + 1;
  journal.fromDay = time.dayIndex + 1;
  journal.baseline = baselineOf(draft);
  return entry;
}

/**
 * The player leaves a game still running: the journal gets a last page about the days since the
 * previous one, written at the current hour. Unchanged state if the game is over or the journal
 * already has its last page.
 */
export function abandonJournal(
  state: SimulationState,
  content: SimulationContent,
): SimulationState {
  if (state.status !== 'running' || state.journal?.entries.at(-1)?.ending) return state;
  const draft = structuredClone(state);
  writeLastPage(
    draft,
    content,
    getTimeInfo(Math.max(0, draft.tick - 1), content.scenario),
    'abandoned',
  );
  return draft;
}

/**
 * The player's own lines on a page: a mood and a reflection, both optional. `editedAt` is the
 * real time (ISO) supplied by the caller. Unchanged state for an unknown page.
 */
export function writeReflection(
  state: SimulationState,
  entryId: string,
  mood: JournalMood | null,
  reflection: string,
  editedAt: string,
): SimulationState {
  const journal = state.journal;
  const index = journal?.entries.findIndex((e) => e.id === entryId) ?? -1;
  if (!journal || index < 0) return state;
  const entries = [...journal.entries];
  const entry = entries[index] as JournalEntry;
  entries[index] = {
    ...entry,
    mood: mood && JOURNAL_MOODS.includes(mood) ? mood : null,
    reflection: reflection.trim().slice(0, REFLECTION_MAX),
    editedAt,
  };
  return { ...state, journal: { ...journal, entries } };
}

// ---------------------------------------------------------------------------------------------
// Writing a page
// ---------------------------------------------------------------------------------------------

/** Log entries the journal leaves out: routine notes rather than story. */
const ROUTINE = new Set(['milestone', 'lantern-dark', 'manual-care', 'supportive-care']);
const ROUTINE_RADIO = new Set<RadioKind>(['chatter', 'weather', 'personal', 'report']);
/** Good news on the radio. */
const GOOD_RADIO = new Set<RadioKind>(['sweep', 'sweepToday', 'drop', 'lockdown']);

function isStory(e: EventLogEntry): boolean {
  if (ROUTINE.has(e.eventId)) return false;
  const kind = radioKind(e);
  return !kind || !ROUTINE_RADIO.has(kind);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function journalDateLabel(entry: Pick<JournalEntry, 'date'>): string {
  const [y, m, d] = entry.date.split('-').map(Number) as [number, number, number];
  return calendarDate(y, m, d, 'long');
}

/** The scenario's own words for the page being written (set by `composeEntry`). */
let story: SimulationContent['story'];

/**
 * A sentence (or a phrase) of the page, in the game's language: the scenario's own (the quake,
 * its shocks, the ending), else the shared one.
 */
const n = (key: string, params?: TextParams) => tell(story, 'narrative', key, params);

function dayDate(day: number, content: SimulationContent): string {
  const t = getTimeInfo(day * 24, content.scenario);
  return calendarDate(t.year, t.month, t.day, 'long');
}

/** Sentences of a paragraph, the empty ones left out. */
function join(parts: string[]): string {
  const gap = n('sentenceSpace') === 'no' ? '' : ' ';
  return parts.filter(Boolean).join(gap);
}

const times = (k: number) => (k >= 1 && k <= 5 ? n(`times${String(k)}`) : n('timesMany', { n: k }));
const count = (k: number) => (k >= 0 && k <= 9 ? n(`n${String(k)}`) : num(k));

/** What happened in the period, gathered from its log entries. */
interface Facts {
  firstPage: boolean;
  quake: boolean;
  aftershocks: number;
  knockedOut: string[];
  suppliesLost: boolean;
  injuries: string[];
  illnesses: string[];
  recovered: boolean;
  treated: boolean;
  crises: string[];
  trips: number;
  forcedTrips: number;
  outcomes: string[];
  kcal: number;
  waterL: number;
  finds: string[];
  /** Trips to look for the rescue teams, mishaps on the way, what was seen and left out there. */
  signalTrips: number;
  mishaps: string[];
  rescueSigns: RescueSign[];
  signalsLeft: boolean;
  breakdowns: string[];
  repairs: string[];
  crack: boolean;
  spoilage: boolean;
  outage: boolean;
  fuelOut: boolean;
  air: string[];
  foodLow: boolean;
  foodOut: boolean;
  waterLow: boolean;
  waterOut: boolean;
  radio: RadioKind[];
  hatchOpen: boolean;
  /** Transmissions the survivor sent, and the answers that came (their sequence numbers). */
  commsSent: number;
  commsAnswers: number[];
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A mishap of an older save's log ("you cut your hand…"), told in the first person. */
function legacyMishap(m: string): string {
  const own = m
    .replace(/^[Yy]ou /, 'I ')
    .replace(/\byour\b/g, 'my')
    .replace(/\byou\b/g, 'me');
  return own.startsWith('I ') ? own : lower(own);
}

/** The equipment an event id names (`breakdown-<id>`), or what an older save's title says. */
function equipmentName(
  content: SimulationContent,
  id: string,
  prefix: string,
  title: string,
  legacy: RegExp,
): string {
  const def = content.catalog.find((d) => d.id === id.slice(prefix.length));
  return def ? midSentence(def.name) : lower(title.replace(legacy, ''));
}

function gather(moments: EventLogEntry[], content: SimulationContent, firstPage: boolean): Facts {
  const f: Facts = {
    firstPage,
    quake: false,
    aftershocks: 0,
    knockedOut: [],
    suppliesLost: false,
    injuries: [],
    illnesses: [],
    recovered: false,
    treated: false,
    crises: [],
    trips: 0,
    forcedTrips: 0,
    outcomes: [],
    kcal: 0,
    waterL: 0,
    finds: [],
    signalTrips: 0,
    mishaps: [],
    rescueSigns: [],
    signalsLeft: false,
    breakdowns: [],
    repairs: [],
    crack: false,
    spoilage: false,
    outage: false,
    fuelOut: false,
    air: [],
    foodLow: false,
    foodOut: false,
    waterLow: false,
    waterOut: false,
    radio: [],
    hatchOpen: false,
    commsSent: 0,
    commsAnswers: [],
  };
  const add = <T>(to: T[], s: T) => {
    if (!to.includes(s)) to.push(s);
  };
  for (const e of moments) {
    const id = e.eventId;
    const random = content.events.find((d) => d.id === id);
    const kind = radioKind(e);
    if (id === 'earthquake') f.quake = true;
    else if (id === 'aftershock') f.aftershocks += 1;
    else if (id.startsWith('quake-failure-'))
      add(f.knockedOut, equipmentName(content, id, 'quake-failure-', e.title, / knocked out$/));
    else if (id === 'quake-supplies') f.suppliesLost = true;
    else if (id === 'quake-injury') add(f.injuries, 'quake');
    else if (id === 'expedition-injured') {
      add(f.injuries, 'ruins');
      f.outcomes.push('injured');
      tripFacts(f, e);
    } else if (id === 'illness-recovered') f.recovered = true;
    else if (id === 'treat-illness' || id === 'treat-injury') f.treated = true;
    else if (['dehydrated', 'starving', 'hypothermia', 'exhausted', 'health-critical'].includes(id))
      add(f.crises, id);
    else if (id === 'expedition-depart') {
      f.trips += 1;
      if (e.severity === 'critical') f.forcedTrips += 1;
      if (e.trip ? e.trip.signal : e.message.includes('look for the rescue teams'))
        f.signalTrips += 1;
    } else if (id.startsWith('expedition-')) {
      f.outcomes.push(id.slice('expedition-'.length));
      tripFacts(f, e);
    } else if (id.startsWith('breakdown-'))
      add(f.breakdowns, equipmentName(content, id, 'breakdown-', e.title, / broke down$/));
    else if (id.startsWith('repaired-'))
      add(f.repairs, equipmentName(content, id, 'repaired-', e.title, / repaired$/));
    else if (id === 'power-outage') f.outage = true;
    else if (id === 'fuel-out') f.fuelOut = true;
    else if (id === 'air-poor' || id === 'cold' || id === 'humid') add(f.air, id);
    else if (id === 'food-low') f.foodLow = true;
    else if (id === 'food-out') f.foodOut = true;
    else if (id === 'water-low') f.waterLow = true;
    else if (id === 'water-out') f.waterOut = true;
    else if (id === 'lockdown-over') f.hatchOpen = true;
    else if (id === 'radio-out') f.commsSent += 1;
    else if (id === 'radio-answer') f.commsAnswers.push(e.seq);
    else if (id === 'radio-scan') continue;
    else if (kind) add(f.radio, kind);
    else if (random) {
      const effect = random.effect.type;
      if (effect === 'illness') add(f.illnesses, midSentence(random.title));
      else if (effect === 'injury') add(f.injuries, 'accident');
      else if (effect === 'structuralDamage') f.crack = true;
      else if (effect === 'foodSpoilage') f.spoilage = true;
      else add(f.breakdowns, midSentence(random.title));
    }
  }
  return f;
}

/** What a trip's return brought and met: its facts, or (older saves) its English message. */
function tripFacts(f: Facts, e: EventLogEntry): void {
  const add = <T>(to: T[], s: T) => {
    if (!to.includes(s)) to.push(s);
  };
  const t = e.trip;
  if (t) {
    f.kcal += t.kcal ?? 0;
    f.waterL += t.waterL ?? 0;
    for (const item of t.finds ?? []) add(f.finds, item);
    for (const k of t.mishaps ?? []) add(f.mishaps, n(`mishap${String(k + 1)}`));
    for (const s of t.signs ?? []) add(f.rescueSigns, s);
    if (t.signalsLeft) f.signalsLeft = true;
    return;
  }
  for (const m of e.message.matchAll(/\(([\d,]+) kcal\)/g))
    f.kcal += Number(m[1]?.replace(/,/g, ''));
  for (const m of e.message.matchAll(/([\d.]+) L of water/g)) f.waterL += Number(m[1]);
  const found = /You also found an? ([^(:]+?)(?: \(|:)/.exec(e.message);
  if (found?.[1]) add(f.finds, found[1]);
  const way = /On the way: ([^.]+)\./.exec(e.message);
  for (const m of way?.[1]?.split('; ') ?? [])
    add(f.mishaps, legacyMishap(m.replace(/ \(health [^)]*\)$/, '')));
  if (e.message.includes('painted army marker'))
    add(f.rescueSigns, e.message.includes('right now') ? 'tracks' : 'marker');
  else if (e.message.includes('burnt-out flare')) add(f.rescueSigns, 'old');
  if (e.message.includes('You left signals')) f.signalsLeft = true;
}

/** A sentence of the page, with the title it would give the page if it leads. */
interface Beat {
  key: string;
  title: string;
  text: string;
  /** Hard news leads the page and colours its opening. */
  hard: boolean;
  /** Background news: told only on a page with little else to tell. */
  minor?: boolean;
}

/** Picks one of `count` ways to say something (the same one in every language). */
type Chooser = (key: string, count: number) => number;

function beats(
  f: Facts,
  state: SimulationState,
  content: SimulationContent,
  pick: Chooser,
): Beat[] {
  const out: Beat[] = [];
  const beat = (key: string, title: string, hard: boolean, text: string) =>
    out.push({ key, title: n(title), hard, text });
  /** One of the variants `<base>1`, `<base>2`… */
  const say1 = (key: string, base: string, variants: number, params?: TextParams) =>
    n(`${base}${String(pick(key, variants) + 1)}`, params);

  // Trips outside.
  if (f.trips > 0 || f.outcomes.length > 0) {
    const went =
      f.forcedTrips > 0
        ? n('wentForced')
        : f.signalTrips > 0 && f.trips === 1
          ? n('wentSignals')
          : f.trips > 1
            ? n('wentMany', { times: times(f.trips) })
            : say1('trip-go', 'wentOnce', 2);
    const found: string[] = [];
    if (f.kcal > 0) found.push(n(f.kcal >= 4000 ? 'foundFoodLots' : 'foundFoodLittle'));
    if (f.waterL > 0) found.push(n(f.waterL >= 1.2 ? 'foundWaterSome' : 'foundWaterSips'));
    for (const item of f.finds) found.push(withArticle(item));
    const cache = f.outcomes.includes('cache');
    const hurt = f.outcomes.includes('injured');
    const empty = f.outcomes.includes('nothing');
    const result: string[] = [];
    if (found.length > 0)
      result.push(n(cache ? 'cameBackCache' : 'cameBack', { list: list(found) }));
    if (hurt) result.push(n('tripHurt'));
    if (empty && found.length === 0) result.push(n('tripEmpty'));
    // The details of the trip: mishaps, signs of the rescue teams, signals left behind.
    if (f.mishaps.length > 0) result.push(n('onTheWay', { list: list(f.mishaps) }));
    if (f.rescueSigns.includes('tracks')) result.push(n('signTracks'));
    else if (f.rescueSigns.includes('marker')) result.push(n('signMarker'));
    else if (f.rescueSigns.includes('old')) result.push(n('signOld'));
    if (f.signalsLeft) result.push(n('signalsLeft'));
    beat(
      'trip',
      hurt
        ? 'tripHurtTitle'
        : cache
          ? 'tripCacheTitle'
          : empty && found.length === 0
            ? 'tripEmptyTitle'
            : 'tripTitle',
      hurt || f.forcedTrips > 0,
      join([went, ...result]),
    );
  }

  // The quake and its aftershocks.
  if (f.quake && f.firstPage) {
    beat(
      'quake',
      'quakeTitle',
      true,
      join([
        say1('quake', 'quake', 2),
        f.suppliesLost ? n('quakeLost') : '',
        f.knockedOut.length > 0 ? n('quakeKnocked', { list: list(f.knockedOut) }) : '',
        f.aftershocks > 1
          ? n('quakeAftershocks', { times: times(f.aftershocks) })
          : f.aftershocks === 1
            ? n('quakeAftershock')
            : '',
      ]),
    );
  } else if (f.aftershocks > 0 || f.knockedOut.length > 0) {
    const knocked = f.knockedOut.length > 0 ? n('shocksKnocked', { list: list(f.knockedOut) }) : '';
    const many = f.aftershocks > 1;
    const params = { times: times(f.aftershocks), count: capitalize(count(f.aftershocks)) };
    beat(
      'shocks',
      'shocksTitle',
      many || f.knockedOut.length > 0,
      join([say1('shocks', many ? 'shocksMany' : 'shocksOne', 2, params), knocked]),
    );
  }

  // Body and health.
  const hurtAtHome = f.injuries.filter((i) => i !== 'ruins');
  if (hurtAtHome.length > 0 && !(f.quake && f.firstPage))
    beat('injury', 'injuryTitle', true, n('injuryHome'));
  if (f.quake && f.firstPage && f.injuries.includes('quake'))
    beat('quake-injury', 'quakeTitle', true, n('quakeInjury'));
  if (f.illnesses.length > 0) {
    const which = pick('illness', 2);
    const illnesses = list(f.illnesses.map(withArticle));
    beat(
      'illness',
      'illnessTitle',
      true,
      which === 0
        ? join([
            n('illness1', { list: illnesses }),
            n(f.recovered ? 'illnessPassed' : 'illnessStill'),
          ])
        : join([
            n('illness2', { list: capitalize(illnesses) }),
            n(f.recovered ? 'illnessOver' : 'illnessHope'),
          ]),
    );
  } else if (f.recovered) beat('recovered', 'recoveredTitle', false, n('recovered'));
  if (f.treated && (f.illnesses.length > 0 || f.injuries.length > 0))
    out.push({ key: 'treated', title: n('treatedTitle'), hard: false, text: n('treated') });
  if (f.crises.length > 0) {
    const what: Record<string, string> = {
      dehydrated: 'crisisDehydrated',
      starving: 'crisisStarving',
      hypothermia: 'crisisHypothermia',
      exhausted: 'crisisExhausted',
      'health-critical': 'crisisHealth',
    };
    beat(
      'crisis',
      'crisisTitle',
      true,
      n('crisis', { list: list(f.crises.map((c) => n(what[c] ?? c))) }),
    );
  }

  // Supplies.
  const which = (food: boolean, water: boolean) =>
    food && water ? 'Both' : water ? 'Water' : 'Food';
  if (f.waterOut || f.foodOut)
    beat(
      f.waterOut ? 'water-out' : 'food-out',
      'outTitle',
      true,
      n(`out${which(f.foodOut, f.waterOut)}`),
    );
  else if (f.waterLow || f.foodLow)
    beat(
      'supplies-low',
      'lowTitle',
      false,
      say1('supplies-low', `low${which(f.foodLow, f.waterLow)}`, 2),
    );
  if (f.spoilage) beat('spoilage', 'spoilageTitle', false, n('spoilage'));

  // The shelter.
  if (f.breakdowns.length > 0) {
    const v = pick('breakdown', 2) + 1;
    const repairs = { list: list(f.repairs) };
    beat(
      'breakdown',
      'breakdownTitle',
      f.breakdowns.length > 1,
      join([
        n(`breakdown${String(v)}`, { list: list(f.breakdowns) }),
        f.repairs.length > 0
          ? n(`breakdownRepaired${String(v)}`, repairs)
          : v === 2
            ? n('breakdownFixFirst')
            : '',
      ]),
    );
  } else if (f.repairs.length > 0)
    beat('repair', 'repairTitle', false, n('repair', { list: list(f.repairs) }));
  if (f.crack) beat('crack', 'crackTitle', false, n('crack'));
  if (f.outage || f.fuelOut)
    beat('outage', 'outageTitle', false, n(f.outage ? 'outage' : 'fuelOut'));
  if (f.air.length > 0) {
    const what: Record<string, string> = {
      'air-poor': 'airPoor',
      cold: 'airCold',
      humid: 'airHumid',
    };
    beat('air', 'airTitle', false, n('air', { list: list(f.air.map((a) => n(what[a] ?? a))) }));
  }

  // The radio.
  const r = state.radio;
  const today = Math.floor(state.tick / 24);
  if (f.radio.includes('lockdown') || f.hatchOpen) beat('hatch', 'hatchTitle', false, n('hatch'));
  const sweep = r.knownSweeps.find((w) => w.toDay >= today);
  if (f.radio.includes('sweepToday'))
    beat('sweep-today', 'sweepTodayTitle', false, n('sweepToday'));
  else if (f.radio.includes('sweep') && sweep)
    beat(
      'sweep',
      'sweepTitle',
      false,
      n('sweep', { from: dayDate(sweep.fromDay, content), to: dayDate(sweep.toDay, content) }),
    );
  const drop = r.knownDrops.at(-1);
  if (f.radio.includes('drop') && drop)
    beat('drop', 'dropTitle', false, say1('drop', 'drop', 2, { to: dayDate(drop.toDay, content) }));
  // Talking back: one line for the period at most, the most important contact first.
  const comms = state.radio.comms;
  if (comms && (f.commsSent > 0 || f.commsAnswers.length > 0)) {
    const answered = comms.records.filter(
      (r) => r.answerSeq !== undefined && f.commsAnswers.includes(r.answerSeq),
    );
    if (answered.some((r) => r.action === 'location'))
      beat('comms', 'commsTitle', false, n('commsLocated'));
    else if (answered.some((r) => r.group)) beat('comms', 'commsTitle', false, n('commsGroup'));
    else if (answered.length > 0 || f.commsAnswers.length > 0)
      beat('comms', 'commsTitle', false, say1('comms', 'commsAnswered', 2));
    else if (f.commsSent >= 2)
      out.push({
        key: 'comms',
        title: n('commsSilenceTitle'),
        hard: false,
        minor: true,
        text: n('commsSilence'),
      });
  }
  if (f.radio.includes('bulletin'))
    out.push({
      key: 'bulletin',
      title: n('bulletinTitle'),
      hard: false,
      minor: true,
      text: say1('bulletin', 'bulletin', 3),
    });
  return out;
}

function conditionOf(state: SimulationState): JournalCondition {
  const h = state.human;
  if (h.health < 25) return 'critical';
  if (h.health < 50 || h.hydration < 40 || h.hunger > 70) return 'weak';
  if (h.health < 75 || h.fatigue > 60 || h.injury > 20 || h.illness) return 'strained';
  return 'steady';
}

function summary(
  state: SimulationState,
  content: SimulationContent,
  journal: JournalState,
  condition: JournalCondition,
  pick: Chooser,
  uneasy = false,
): string[] {
  const out: string[] = [];
  const diff = state.human.health - journal.baseline.health;
  const feel: Record<JournalCondition, string> = {
    steady: uneasy ? 'feelSteadyUneasy' : 'feelSteady',
    strained: 'feelStrained',
    weak: 'feelWeak',
    critical: 'feelCritical',
  };
  if (diff <= -10) out.push(n('weaker'));
  else if (diff >= 10) out.push(n('stronger'));
  out.push(n(`${feel[condition]}${String(pick('feel', 2) + 1)}`));

  const r = resourceView(state, content);
  const days = (d: number) => {
    const k = Math.floor(d);
    return k <= 1 ? n('aboutADay') : n('aboutDays', { count: count(k) });
  };
  const food = r.foodKcal <= 0 ? null : Number.isFinite(r.foodDays) ? days(r.foodDays) : null;
  const water =
    r.potableWaterL <= 0 ? null : Number.isFinite(r.waterDays) ? days(r.waterDays) : null;
  if (food && water && Math.floor(r.foodDays) < 10 && Math.floor(r.waterDays) < 10)
    out.push(n('haveBoth', { food, water }));
  else if (food && Math.floor(r.foodDays) < 10) out.push(n('haveFood', { food }));
  else if (water && Math.floor(r.waterDays) < 10) out.push(n('haveWater', { water }));
  else if (food && water) out.push(n('storesLast'));
  if (r.foodKcal <= 0) out.push(n('noFood'));
  if (r.potableWaterL <= 0) out.push(n('noWater'));
  return out;
}

function closing(state: SimulationState, content: SimulationContent, pick: Chooser): string {
  const r = resourceView(state, content);
  const today = Math.floor(state.tick / 24);
  const lockdown = lockdownDays(content);
  const sweep = state.radio.knownSweeps.find((w) => w.fromDay > today);
  const drop = state.radio.knownDrops.find((w) => w.toDay >= today);
  if (r.potableWaterL <= 0 || r.waterDays < 2) return n('closeWater');
  if (r.foodKcal <= 0 || r.foodDays < 3) return n('closeFood');
  if (sweep) return n('closeSweep', { date: dayDate(sweep.fromDay, content) });
  if (drop) return n('closeDrop');
  if (today + 1 < lockdown) {
    const left = lockdown - today - 1;
    const span = left === 1 ? n('oneMoreDay') : n('moreDays', { count: count(left) });
    const v = pick('close-lockdown', 3) + 1;
    return n(`closeLockdown${String(v)}`, { span: v === 2 ? capitalize(span) : span });
  }
  const left = content.scenario.durationDays - today - 1;
  return n(`close${String(pick('close', 3) + 1)}`, { count: capitalize(count(left)) });
}

function opening(f: Facts, period: number, hard: boolean, toDay: number, pick: Chooser): string {
  if (f.firstPage)
    return f.quake ? n(`openFirst${String(pick('open-first', 2) + 1)}`) : n('openDisaster');
  if (hard) return n(`openHard${String(pick('open-hard', 3) + 1)}`);
  const v = pick('open', 4) + 1;
  if (v === 4) return n(period % 2 === 0 ? 'openRoutine' : 'openWalls');
  return n(`open${String(v)}`, { day: toDay });
}

/** A line about the survivor's state of mind, from the stress share and what caused it. */
interface MindLine {
  key: string;
  text: string;
  /** Weighing on the survivor (rather than easing). */
  uneasy: boolean;
}

/**
 * At most one line a page, only when the stress share is rising, clearly easing, or high with
 * nothing said about it for two pages, and only about causes the simulation actually saw. The
 * same observation does not come back within three pages.
 */
function mindLine(
  f: Facts,
  state: SimulationState,
  content: SimulationContent,
  journal: JournalState,
  pick: Chooser,
): MindLine | null {
  const cfg = stressConfig(content);
  if (!cfg || f.firstPage) return null;
  const s = stressOf(state);
  const now = s.strain;
  const before = journal.baseline.strain ?? 0;
  // The last pages' lines: no observation comes back within three pages.
  const recent = journal.entries.slice(-3).map((e) => e.mind);
  const quietLately = journal.entries.slice(-2).every((e) => !e.mind);
  /** `key` is also the text's key: `mindDark1`, `mindDark2`… for the variants. */
  const line = (key: string, uneasy: boolean, variants: number): MindLine | null => {
    if (recent.includes(key)) return null;
    const base = key.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
    return { key, uneasy, text: n(`${base}${String(pick(key, variants) + 1)}`) };
  };

  // Weighing on the mind: when it got worse, or now and then while it stays high.
  if (now >= 10 && (now - before >= 2 || (now >= 15 && quietLately))) {
    const setbacks =
      f.aftershocks +
      f.injuries.length +
      f.breakdowns.length +
      f.knockedOut.length +
      (f.outage ? 1 : 0) +
      (f.crack ? 1 : 0) +
      (f.foodOut || f.waterOut ? 1 : 0) +
      (f.radio.includes('bulletin') ? 1 : 0);
    const dark = s.darkHours >= 24;
    const silent = state.tick - s.lastNewsTick > cfg.silence.graceHours;
    const options: (MindLine | null)[] = [
      dark ? line('mind-dark', true, 2) : null,
      silent ? line('mind-silence', true, 2) : null,
      setbacks >= 3 ? line('mind-setbacks', true, 2) : null,
      now >= 15 ? line('mind-isolation', true, 2) : null,
    ];
    return options.find((o) => o !== null) ?? null;
  }
  if (before - now >= 3) {
    const trip = f.outcomes.some((o) => o === 'cache' || o === 'supplies');
    const hope = f.hatchOpen || f.radio.some((r) => GOOD_RADIO.has(r));
    const light = (s.recent.lightsBack?.tick ?? -1) >= journal.sinceTick;
    const options: (MindLine | null)[] = [
      trip ? line('mind-trip', false, 2) : null,
      light ? line('mind-light', false, 1) : null,
      hope ? line('mind-hope', false, 2) : null,
      f.repairs.length > 0 ? line('mind-repair', false, 1) : null,
      line('mind-better', false, 2),
    ];
    return options.find((o) => o !== null) ?? null;
  }
  return null;
}

function composeEntry(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  journal: JournalState,
  ending?: JournalEnding,
): JournalEntry {
  story = content.story;
  // The stocktaking page is not one of the three-day pages.
  const period = journal.entries.filter((e) => !e.kind).length;
  const pick: Chooser = (key, variants) =>
    Math.floor(hashRandom(draft.seed, 'journal', period, key) * variants);
  const logged = draft.events.filter((e) => e.tick >= journal.sinceTick && isStory(e));
  const facts = gather(logged, content, period === 0 && journal.fromDay === 0);
  const all = beats(facts, draft, content, pick);
  const hard = all.filter((b) => b.hard);
  const lead = hard[0] ?? all.find((b) => !b.minor) ?? all[0];
  const normal = all.filter((b) => !b.hard && !b.minor);
  const minor = all.filter((b) => b.minor);
  const chosen = [...hard, ...normal, ...(hard.length + normal.length < 2 ? minor : [])].slice(
    0,
    4,
  );
  const condition = conditionOf(draft);
  const toDay = time.dayNumber;
  if (ending) {
    const last = lastWords(draft, journal, ending, toDay, pick);
    const story = chosen.filter((b) => !(ending === 'rescued' && b.key === 'trip'));
    return {
      ...pageBase(draft, time, journal, period, logged),
      title: last.title,
      paragraphs: [last.opening, join(story.map((b) => b.text)), last.closing].filter(Boolean),
      condition,
      ending,
    };
  }
  const mind = mindLine(facts, draft, content, journal, pick);
  const paragraphs = [
    join([
      opening(facts, period, hard.length > 0, toDay, pick),
      chosen[0]?.text ?? n(`quiet${String(pick('quiet', 3) + 1)}`),
    ]),
    join(chosen.slice(1).map((b) => b.text)),
    join([
      ...(mind ? [mind.text] : []),
      ...summary(draft, content, journal, condition, pick, mind?.uneasy),
      closing(draft, content, pick),
    ]),
  ].filter(Boolean);
  return {
    ...pageBase(draft, time, journal, period, logged),
    title:
      lead?.title ??
      (facts.firstPage ? n('titleFirst') : n(`titleQuiet${String(pick('title-quiet', 3) + 1)}`)),
    paragraphs,
    condition,
    ...(mind ? { mind: mind.key } : {}),
  };
}

function pageBase(
  draft: SimulationState,
  time: TimeInfo,
  journal: JournalState,
  period: number,
  logged: EventLogEntry[],
): Omit<JournalEntry, 'title' | 'paragraphs' | 'condition'> {
  const moments: JournalMoment[] = logged.map((e) => ({
    tick: e.tick,
    eventId: e.eventId,
    title: e.title,
    category: e.category,
    severity: e.severity,
  }));
  return {
    id: `journal-${String(period)}`,
    period,
    fromDay: Math.min(journal.fromDay + 1, time.dayNumber),
    toDay: time.dayNumber,
    date: `${String(time.year)}-${pad(time.month)}-${pad(time.day)}`,
    fromTick: journal.sinceTick,
    toTick: draft.tick,
    createdTick: draft.tick,
    moments,
    mood: null,
    reflection: '',
    editedAt: null,
  };
}

/** Opening, closing and title of the last page. */
function lastWords(
  draft: SimulationState,
  journal: JournalState,
  ending: JournalEnding,
  day: number,
  pick: Chooser,
): { title: string; opening: string; closing: string } {
  const trips = draft.trips.count;
  const pages = journal.entries.length + 1;
  const tally = n('tally', {
    days: capitalize(count(day)),
    trips:
      trips === 0
        ? n('tripsNone')
        : trips === 1
          ? n('tripsOne')
          : n('tripsMany', { count: count(trips) }),
    pages: pages === 1 ? n('pagesOne') : n('pagesMany', { count: count(pages) }),
  });
  if (ending === 'survived')
    return {
      title: n('endSurvivedTitle'),
      opening: n(`endSurvived${String(pick('end-survived', 2) + 1)}`, { day }),
      closing: join([tally, n('endSurvivedClose')]),
    };
  // Found at the hatch thanks to the radio, or out in the ruins.
  const byRadio = draft.events.some((e) => e.eventId === 'radio-rescue');
  if (ending === 'rescued')
    return {
      title: n('endRescuedTitle'),
      opening: n(`endRescued${byRadio ? 'Radio' : ''}${String(pick('end-rescued', 2) + 1)}`),
      closing: join([tally, n('endRescuedClose')]),
    };
  return {
    title: n('endAbandonedTitle'),
    opening: n(`endAbandoned${String(pick('end-abandoned', 2) + 1)}`),
    closing: join([tally, n('endAbandonedClose')]),
  };
}
