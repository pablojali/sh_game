import type { EventLogEntry } from '../types/event.types.ts';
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
import { hashRandom } from './RandomGenerator.ts';
import { calendarDate, resourceView } from './selectors.ts';
import { stressConfig, strainOf, stressOf } from './StressEngine.ts';
import { getTimeInfo, type TimeInfo } from './TimeEngine.ts';

/**
 * The personal journal. Every third survival day, as the survivor lies down to sleep, a page is
 * written from what actually happened since the last one: the event log of the period and the
 * survivor's state. Pure and deterministic (wording is picked by hashes of the seed), so a page
 * never changes and is written exactly once: the period bounds live in the saved state.
 *
 * The page is first-person English with no gendered words for the narrator, so it reads the
 * same for any character. The player's mood and reflection are the only parts they edit.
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
const ROUTINE_RADIO = new Set([
  'Radio',
  'Radio: weather',
  'Radio: looking for someone',
  'Radio: situation report',
]);

function isStory(e: EventLogEntry): boolean {
  if (ROUTINE.has(e.eventId)) return false;
  if (e.category === 'radio') return !ROUTINE_RADIO.has(e.title);
  return true;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function journalDateLabel(entry: Pick<JournalEntry, 'date'>): string {
  const [y, m, d] = entry.date.split('-').map(Number) as [number, number, number];
  return calendarDate(y, m, d, 'long');
}

function dayDate(day: number, content: SimulationContent): string {
  const t = getTimeInfo(day * 24, content.scenario);
  return `${MONTHS[t.month - 1] ?? ''} ${String(t.day)}`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times'];
const times = (n: number) => TIMES[n] ?? `${String(n)} times`;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n: number) => WORDS[n] ?? String(n);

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
  rescueSigns: ('marker' | 'tracks' | 'old')[];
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
  radio: string[];
  hatchOpen: boolean;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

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
  };
  const add = (to: string[], s: string) => {
    if (!to.includes(s)) to.push(s);
  };
  for (const e of moments) {
    const id = e.eventId;
    const random = content.events.find((d) => d.id === id);
    if (id === 'earthquake') f.quake = true;
    else if (id === 'aftershock') f.aftershocks += 1;
    else if (id.startsWith('quake-failure-'))
      add(f.knockedOut, lower(e.title.replace(/ knocked out$/, '')));
    else if (id === 'quake-supplies') f.suppliesLost = true;
    else if (id === 'quake-injury') add(f.injuries, 'quake');
    else if (id === 'expedition-injured') {
      add(f.injuries, 'ruins');
      f.outcomes.push('injured');
    } else if (id === 'illness-recovered') f.recovered = true;
    else if (id === 'treat-illness' || id === 'treat-injury') f.treated = true;
    else if (['dehydrated', 'starving', 'hypothermia', 'exhausted', 'health-critical'].includes(id))
      add(f.crises, id);
    else if (id === 'expedition-depart') {
      f.trips += 1;
      if (e.severity === 'critical') f.forcedTrips += 1;
      if (e.message.includes('look for the rescue teams')) f.signalTrips += 1;
    } else if (id.startsWith('expedition-')) {
      f.outcomes.push(id.slice('expedition-'.length));
      for (const m of e.message.matchAll(/\(([\d,]+) kcal\)/g))
        f.kcal += Number(m[1]?.replace(/,/g, ''));
      for (const m of e.message.matchAll(/([\d.]+) L of water/g)) f.waterL += Number(m[1]);
      const found = /You also found an? ([^(:]+?)(?: \(|:)/.exec(e.message);
      if (found?.[1]) add(f.finds, found[1]);
      const way = /On the way: ([^.]+)\./.exec(e.message);
      for (const m of way?.[1]?.split('; ') ?? [])
        add(f.mishaps, m.replace(/ \(health [^)]*\)$/, ''));
      if (e.message.includes('painted army marker'))
        add(f.rescueSigns, e.message.includes('right now') ? 'tracks' : 'marker');
      else if (e.message.includes('burnt-out flare')) add(f.rescueSigns, 'old');
      if (e.message.includes('You left signals')) f.signalsLeft = true;
    } else if (id.startsWith('breakdown-'))
      add(f.breakdowns, lower(e.title.replace(/ broke down$/, '')));
    else if (id.startsWith('repaired-')) add(f.repairs, lower(e.title.replace(/ repaired$/, '')));
    else if (id === 'power-outage') f.outage = true;
    else if (id === 'fuel-out') f.fuelOut = true;
    else if (id === 'air-poor' || id === 'cold' || id === 'humid') add(f.air, id);
    else if (id === 'food-low') f.foodLow = true;
    else if (id === 'food-out') f.foodOut = true;
    else if (id === 'water-low') f.waterLow = true;
    else if (id === 'water-out') f.waterOut = true;
    else if (id === 'lockdown-over') f.hatchOpen = true;
    else if (e.category === 'radio') add(f.radio, e.title);
    else if (random) {
      const effect = random.effect.type;
      if (effect === 'illness') add(f.illnesses, lower(random.title));
      else if (effect === 'injury') add(f.injuries, 'accident');
      else if (effect === 'structuralDamage') f.crack = true;
      else if (effect === 'foodSpoilage') f.spoilage = true;
      else add(f.breakdowns, lower(random.title));
    }
  }
  return f;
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

function beats(
  f: Facts,
  state: SimulationState,
  content: SimulationContent,
  pick: Chooser,
): Beat[] {
  const out: Beat[] = [];
  const beat = (key: string, title: string, hard: boolean, variants: string[]) =>
    out.push({ key, title, hard, text: pick(key, variants) });

  // Trips outside.
  if (f.trips > 0 || f.outcomes.length > 0) {
    const went =
      f.forcedTrips > 0
        ? 'With nothing left, I had no choice but to climb out and search the ruins.'
        : f.signalTrips > 0 && f.trips === 1
          ? 'I went out to look for the rescue teams and to leave signs that someone is down here.'
          : f.trips > 1
            ? `I went out into the ruins ${times(f.trips)}.`
            : pick('trip-go', [
                'I opened the hatch and went out into the ruins.',
                'I climbed the ladder and went out to search the ruins.',
              ]);
    const found: string[] = [];
    if (f.kcal > 0) found.push(f.kcal >= 4000 ? 'a good load of food' : 'a little food');
    if (f.waterL > 0) found.push(f.waterL >= 1.2 ? 'some water' : 'a few sips of water');
    for (const item of f.finds) found.push(`a ${item}`);
    const cache = f.outcomes.includes('cache');
    const hurt = f.outcomes.includes('injured');
    const empty = f.outcomes.includes('nothing');
    let result = '';
    if (found.length > 0)
      result = cache
        ? `Under a collapsed supermarket I found a sealed storeroom and came back with ${list(found)}.`
        : `I came back with ${list(found)}.`;
    if (hurt)
      result +=
        ' The rubble gave way under me and I limped home hurt, with nothing to show for it.';
    if (empty && found.length === 0)
      result += ' Everything nearby has been looted or buried. I came home with nothing.';
    // The details of the trip: mishaps, signs of the rescue teams, signals left behind.
    const firstPerson = (m: string) =>
      m
        .replace(/^You /, 'I ')
        .replace(/\byour\b/g, 'my')
        .replace(/\byou\b/g, 'me');
    if (f.mishaps.length > 0)
      result += ` On the way, ${list(f.mishaps.map(firstPerson).map((m) => (m.startsWith('I ') ? m : lower(m))))}.`;
    if (f.rescueSigns.includes('tracks'))
      result +=
        ' I saw fresh tyre tracks and a painted army marker: a rescue team is searching this district right now.';
    else if (f.rescueSigns.includes('marker'))
      result +=
        ' On a wall I found a painted army marker with a date: a rescue team will sweep this district.';
    else if (f.rescueSigns.includes('old'))
      result +=
        ' All I found were old tyre tracks and a burnt-out flare. They came through here, but long ago.';
    if (f.signalsLeft)
      result +=
        ' I spelled SOS in the rubble and left arrows pointing to the hatch, so they can find me.';
    beat(
      'trip',
      hurt
        ? 'Hurt in the ruins'
        : cache
          ? 'A lucky find'
          : empty && found.length === 0
            ? 'Empty-handed'
            : 'Out into the ruins',
      hurt || f.forcedTrips > 0,
      [`${went} ${result.trim()}`.trim()],
    );
  }

  // The quake and its aftershocks.
  if (f.quake && f.firstPage) {
    const lost = f.suppliesLost ? ' Falling shelves smashed part of my supplies.' : '';
    const knocked = f.knockedOut.length > 0 ? ` The ${list(f.knockedOut)} stopped working.` : '';
    const after =
      f.aftershocks > 1
        ? ` Since then the ground has shaken ${times(f.aftershocks)} more.`
        : f.aftershocks === 1
          ? ' An aftershock followed, as if to remind me.'
          : '';
    beat('quake', 'The ground opened', true, [
      `The quake caught me on the way in and I barely made it down the ladder.${lost}${knocked}${after}`,
      `I can still feel the first shock in my legs: the street heaving, the hatch slamming shut above me.${lost}${knocked}${after}`,
    ]);
  } else if (f.aftershocks > 0 || f.knockedOut.length > 0) {
    const knocked =
      f.knockedOut.length > 0 ? ` One of them knocked out the ${list(f.knockedOut)}.` : '';
    beat('shocks', 'The ground will not rest', f.aftershocks > 1 || f.knockedOut.length > 0, [
      f.aftershocks > 1
        ? `The ground shook ${times(f.aftershocks)}. Every aftershock sends dust down from the ceiling and my heart into my throat.${knocked}`
        : `An aftershock rattled the shelter. I held my breath until the dust settled.${knocked}`,
      f.aftershocks > 1
        ? `${count(f.aftershocks).replace(/^./, (c) => c.toUpperCase())} aftershocks in three days. I have stopped counting the cracks in the walls.${knocked}`
        : `One aftershock, short and sharp. The walls held.${knocked}`,
    ]);
  }

  // Body and health.
  const hurtAtHome = f.injuries.filter((i) => i !== 'ruins');
  if (hurtAtHome.length > 0 && !(f.quake && f.firstPage))
    beat('injury', 'An accident', true, [
      'I hurt myself working in the shelter. Down here, even a small wound is a real danger.',
    ]);
  if (f.quake && f.firstPage && f.injuries.includes('quake'))
    beat('quake-injury', 'The ground opened', true, [
      'Falling debris hit me on the way in. The wound is healing, slowly.',
    ]);
  if (f.illnesses.length > 0)
    beat('illness', 'Sick underground', true, [
      `I came down with ${list(f.illnesses.map((i) => `a ${i}`))}. ${f.recovered ? 'It has passed, and I am grateful.' : 'I am still fighting it.'}`,
      `${list(f.illnesses.map((i) => `A ${i}`))} laid me low. ${f.recovered ? 'The worst is over now.' : 'I hope it passes soon.'}`,
    ]);
  else if (f.recovered)
    beat('recovered', 'Better days', false, ['The illness that had me down has finally passed.']);
  if (f.treated && (f.illnesses.length > 0 || f.injuries.length > 0))
    out.push({
      key: 'treated',
      title: 'Patched up',
      hard: false,
      text: 'I used some of the medical supplies; they will not last forever.',
    });
  if (f.crises.length > 0) {
    const what: Record<string, string> = {
      dehydrated: 'my head pounds from thirst',
      starving: 'hunger gnaws at me day and night',
      hypothermia: 'the cold has got into my bones',
      exhausted: 'I am exhausted to the bone',
      'health-critical': 'my body is close to giving up',
    };
    beat('crisis', 'A difficult stretch', true, [
      `These were dark days: ${list(f.crises.map((c) => what[c] ?? c))}.`,
    ]);
  }

  // Supplies.
  if (f.waterOut || f.foodOut)
    beat(f.waterOut ? 'water-out' : 'food-out', 'Running dry', true, [
      `The last of the ${f.waterOut && f.foodOut ? 'food and water' : f.waterOut ? 'water' : 'food'} ran out.`,
    ]);
  else if (f.waterLow || f.foodLow)
    beat('supplies-low', 'Counting what is left', false, [
      `The ${f.waterLow && f.foodLow ? 'food and water are' : f.waterLow ? 'water is' : 'food is'} running low. I count what is left every evening.`,
      `I checked the stores again. The ${f.waterLow && f.foodLow ? 'food and water' : f.waterLow ? 'water' : 'food'} will not last much longer.`,
    ]);
  if (f.spoilage)
    beat('spoilage', 'Spoiled', false, [
      'Some of the food went bad in the damp. I had to throw it away.',
    ]);

  // The shelter.
  if (f.breakdowns.length > 0)
    beat('breakdown', 'Things break down here', f.breakdowns.length > 1, [
      `The ${list(f.breakdowns)} gave out.${f.repairs.length > 0 ? ` I got the ${list(f.repairs)} working again.` : ''}`,
      `Trouble with the ${list(f.breakdowns)}.${f.repairs.length > 0 ? ` After hours of work, the ${list(f.repairs)} runs again.` : ' Fixing it is now my first job.'}`,
    ]);
  else if (f.repairs.length > 0)
    beat('repair', 'Repairs', false, [
      `I spent hours on the ${list(f.repairs)} and got it working again. Small victories matter down here.`,
    ]);
  if (f.crack)
    beat('crack', 'A new crack', false, [
      'A new crack opened in the wall. I watch it every night.',
    ]);
  if (f.outage || f.fuelOut)
    beat('outage', 'In the dark', false, [
      f.outage
        ? 'The batteries ran flat and the lights went out. The dark down here is total.'
        : 'The generator ran out of fuel.',
    ]);
  if (f.air.length > 0) {
    const what: Record<string, string> = {
      'air-poor': 'the air is stale',
      cold: 'the cold seeps through the walls',
      humid: 'everything is damp',
    };
    beat('air', 'Damp and close', false, [
      `Living down here wears on me: ${list(f.air.map((a) => what[a] ?? a))}.`,
    ]);
  }

  // The radio.
  const r = state.radio;
  const today = Math.floor(state.tick / 24);
  if (f.radio.includes('Radio: lockdown lifted') || f.hatchOpen)
    beat('hatch', 'The hatch can open', false, [
      'The army says the worst is over: from now on, I may go outside. The thought frightens me as much as it tempts me.',
    ]);
  const sweep = r.knownSweeps.find((w) => w.toDay >= today);
  if (f.radio.includes('Radio: rescue team in your district'))
    beat('sweep-today', 'Help is near', false, [
      'The radio says a rescue team is searching my district. If I could only signal them.',
    ]);
  else if (f.radio.includes('Radio: rescue team coming') && sweep)
    beat('sweep', 'Help is coming', false, [
      `The radio announced a rescue team for my district, between ${dayDate(sweep.fromDay, content)} and ${dayDate(sweep.toDay, content)}. For the first time in days, I let myself hope.`,
    ]);
  const drop = r.knownDrops.at(-1);
  if (f.radio.includes('Radio: supply drop') && drop)
    beat('drop', 'News on the radio', false, [
      `Good news on the radio: supplies are being dropped not far from here, until ${dayDate(drop.toDay, content)}. Reaching them will not be easy.`,
      `The radio reported a supply drop nearby. It would mean going out, but it could keep me going.`,
    ]);
  if (f.radio.includes('Radio: emergency bulletin'))
    out.push({
      key: 'bulletin',
      title: 'Bad news on the radio',
      hard: false,
      minor: true,
      text: pick('bulletin', [
        'I heard an emergency bulletin on the radio. The news from the city is grim.',
        'The evening bulletin again: more collapsed buildings, more missing people. I could not sleep after it.',
        'I listened to the bulletin twice. It does not get easier to hear.',
      ]),
    });
  return out;
}

type Chooser = (key: string, variants: string[]) => string;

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
  const feel: Record<JournalCondition, string[]> = {
    steady: uneasy
      ? ['My body is holding up, at least.', 'Physically, I am holding up.']
      : ['My body and mind are holding up.', 'I am holding up well, all things considered.'],
    strained: ['I am worn down, but still standing.', 'Tired and sore, but still going.'],
    weak: ['I am weak. Every task takes twice as long.', 'My strength is slipping away.'],
    critical: [
      'I am in a bad way. I do not know how many more days I have in me.',
      'I can barely stand. I need to rest and heal, or this ends badly.',
    ],
  };
  if (diff <= -10) out.push('I am weaker than I was three days ago.');
  else if (diff >= 10) out.push('I feel stronger than I did three days ago.');
  out.push(pick('feel', feel[condition]));

  const r = resourceView(state, content);
  const days = (d: number) => {
    const n = Math.floor(d);
    return n <= 1 ? 'about a day' : `about ${count(n)} days`;
  };
  const food = r.foodKcal <= 0 ? null : Number.isFinite(r.foodDays) ? days(r.foodDays) : null;
  const water =
    r.potableWaterL <= 0 ? null : Number.isFinite(r.waterDays) ? days(r.waterDays) : null;
  if (food && water && Math.floor(r.foodDays) < 10 && Math.floor(r.waterDays) < 10)
    out.push(`I have food for ${food} and water for ${water}.`);
  else if (food && Math.floor(r.foodDays) < 10) out.push(`I have food for ${food}.`);
  else if (water && Math.floor(r.waterDays) < 10) out.push(`I have water for ${water}.`);
  else if (food && water) out.push('My stores will last a while yet.');
  if (r.foodKcal <= 0) out.push('There is no food left.');
  if (r.potableWaterL <= 0) out.push('There is no water left.');
  return out;
}

function closing(state: SimulationState, content: SimulationContent, pick: Chooser): string {
  const r = resourceView(state, content);
  const today = Math.floor(state.tick / 24);
  const lockdown = lockdownDays(content);
  const sweep = state.radio.knownSweeps.find((w) => w.fromDay > today);
  const drop = state.radio.knownDrops.find((w) => w.toDay >= today);
  if (r.potableWaterL <= 0 || r.waterDays < 2) return 'Water is what keeps me awake at night.';
  if (r.foodKcal <= 0 || r.foodDays < 3)
    return 'I will have to find food soon, whatever is waiting up there.';
  if (sweep)
    return `If the radio is right, the rescue team comes through around ${dayDate(sweep.fromDay, content)}. I mean to be ready.`;
  if (drop) return 'I keep thinking about the supply drop. Is it worth the risk?';
  if (today + 1 < lockdown) {
    const left = lockdown - today - 1;
    const span = left === 1 ? 'one more day' : `${count(left)} more days`;
    return pick('close-lockdown', [
      `The hatch stays shut for ${span}. I can wait.`,
      `${span.replace(/^./, (c) => c.toUpperCase())} before the army lets anyone out. I count them on the wall.`,
      `The hatch must stay closed for ${span}. Patience is all I have.`,
    ]);
  }
  const left = content.scenario.durationDays - today - 1;
  return pick('close', [
    `${count(left).replace(/^./, (c) => c.toUpperCase())} days to go, if the army keeps its word. One day at a time.`,
    'Tomorrow I start again: check the gear, ration the food, listen to the radio.',
    'I try not to think too far ahead. Tonight I sleep; tomorrow I keep going.',
  ]);
}

function opening(f: Facts, period: number, hard: boolean, toDay: number, pick: Chooser): string {
  if (f.firstPage)
    return f.quake
      ? pick('open-first', [
          'Three days since the ground tore the city apart. I am still alive, and underground.',
          'It has been three days since the quake. I am writing this to remember that I am still here.',
        ])
      : 'Three days since the disaster. I am still alive, and underground.';
  if (hard)
    return pick('open-hard', [
      'These have been hard days.',
      'I will not pretend these were good days.',
      'Three more days, and not easy ones.',
    ]);
  return pick('open', [
    'Another three days underground.',
    'Three more days have passed below the ruins.',
    `Day ${String(toDay)}. The days down here are starting to blur together.`,
    period % 2 === 0
      ? 'The routine is becoming familiar, though the uncertainty outside never leaves me.'
      : 'Another few days of the same four walls.',
  ]);
}

/** A line about the survivor's state of mind, from the stress share and what caused it. */
interface MindLine {
  key: string;
  text: string;
  /** Weighing on the survivor (rather than easing). */
  uneasy: boolean;
}

const GOOD_RADIO = [
  'Radio: rescue team coming',
  'Radio: rescue team in your district',
  'Radio: supply drop',
  'Radio: lockdown lifted',
];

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
  const line = (key: string, uneasy: boolean, variants: string[]): MindLine | null =>
    recent.includes(key) ? null : { key, uneasy, text: pick(key, variants) };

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
      (f.radio.includes('Radio: emergency bulletin') ? 1 : 0);
    const dark = s.darkHours >= 24;
    const silent = state.tick - s.lastNewsTick > cfg.silence.graceHours;
    const options: (MindLine | null)[] = [
      dark
        ? line('mind-dark', true, [
            'The dark is getting to me. Without light the hours blur together, and my thoughts keep turning grim.',
            'I have lived in the dark too long. It presses on me even with my eyes closed.',
          ])
        : null,
      silent
        ? line('mind-silence', true, [
            'The radio has said nothing for days. It is easy to believe the world has forgotten me down here.',
            'No voice on the radio, nothing at all. The silence makes the walls feel closer.',
          ])
        : null,
      setbacks >= 3
        ? line('mind-setbacks', true, [
            'One setback after another. Some nights I wonder how much more I can take.',
            'Every time one thing is fixed, something else goes wrong. It wears me down more than the work does.',
          ])
        : null,
      now >= 15
        ? line('mind-isolation', true, [
            'I miss ordinary things: a street full of people, a voice that is not on the radio.',
            'I talk to myself more than I would like to admit. I miss other people.',
          ])
        : null,
    ];
    return options.find((o) => o !== null) ?? null;
  }
  if (before - now >= 3) {
    const trip = f.outcomes.some((o) => o === 'cache' || o === 'supplies');
    const hope = f.hatchOpen || f.radio.some((r) => GOOD_RADIO.includes(r));
    const light = (s.recent.lightsBack?.tick ?? -1) >= journal.sinceTick;
    const options: (MindLine | null)[] = [
      trip
        ? line('mind-trip', false, [
            'Coming home with a full pack did more for my spirits than for my stores.',
            'A good trip outside. For once I came back down the ladder smiling.',
          ])
        : null,
      light
        ? line('mind-light', false, [
            'Having light again changes everything. The shelter feels like a place to live, not a hole to wait in.',
          ])
        : null,
      hope
        ? line('mind-hope', false, [
            'That news lifted a weight I had not noticed I was carrying.',
            'Since the news, the days feel shorter. Waiting is easier with something to wait for.',
          ])
        : null,
      f.repairs.length > 0
        ? line('mind-repair', false, [
            'Getting things working again gave me what I needed most: the feeling that I am not just waiting.',
          ])
        : null,
      line('mind-better', false, [
        'I feel lighter than I did a few days ago.',
        'Something in me has settled. The days feel less heavy.',
      ]),
    ];
    return options.find((o) => o !== null) ?? null;
  }
  return null;
}

const QUIET = [
  'Nothing much happened. I ate, slept, checked the gear and listened to the dust settle. Quiet days are a gift down here, even when they feel endless.',
  'Quiet days. I kept to the routine: rations, repairs, the radio in the evening. The silence is the hardest part.',
  'Little to report. I counted the cans, cleaned the filters and tried not to think about what is going on up there.',
];

function composeEntry(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
  journal: JournalState,
  ending?: JournalEnding,
): JournalEntry {
  const period = journal.entries.length;
  const pick: Chooser = (key, variants) =>
    variants[Math.floor(hashRandom(draft.seed, 'journal', period, key) * variants.length)] ??
    variants[0] ??
    '';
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
      paragraphs: [last.opening, story.map((b) => b.text).join(' '), last.closing].filter(Boolean),
      condition,
      ending,
    };
  }
  const mind = mindLine(facts, draft, content, journal, pick);
  const paragraphs = [
    [
      opening(facts, period, hard.length > 0, toDay, pick),
      chosen[0]?.text ?? pick('quiet', QUIET),
    ].join(' '),
    chosen
      .slice(1)
      .map((b) => b.text)
      .join(' '),
    [
      ...(mind ? [mind.text] : []),
      ...summary(draft, content, journal, condition, pick, mind?.uneasy),
      closing(draft, content, pick),
    ].join(' '),
  ].filter(Boolean);
  return {
    ...pageBase(draft, time, journal, period, logged),
    title:
      lead?.title ??
      (facts.firstPage
        ? 'The first days'
        : pick('title-quiet', ['Quiet days', 'The routine', 'Holding on'])),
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
  const tally = `${count(day).replace(/^./, (c) => c.toUpperCase())} days underground, ${
    trips === 0
      ? 'not one trip outside'
      : trips === 1
        ? 'one trip into the ruins'
        : `${count(trips)} trips into the ruins`
  }, ${count(pages)} ${pages === 1 ? 'page' : 'pages'} in this journal.`;
  if (ending === 'survived')
    return {
      title: 'Out of the shelter',
      opening: pick('end-survived', [
        `Three knocks on the hatch this morning, and a voice: the army. After ${String(day)} days, it is over.`,
        `They came. Soldiers at the hatch, daylight on the ladder. ${String(day)} days, and I am still here to climb out.`,
      ]),
      closing: `${tally} I am taking this journal with me. I want to remember how I got through.`,
    };
  if (ending === 'rescued')
    return {
      title: 'Rescued',
      opening: pick('end-rescued', [
        'A rescue convoy saw my signal in the ruins. I am writing this in the back of a truck, leaving the disaster zone behind.',
        'I was out searching when the convoy found me. I never went back down. I am safe.',
      ]),
      closing: `${tally} The shelter kept me alive. I hope I never see it again.`,
    };
  return {
    title: 'The last page',
    opening: pick('end-abandoned', [
      'This is the last page I will write down here.',
      'I am putting this journal away. I have nothing left to say to it.',
    ]),
    closing: `${tally} Whatever happens next will not be written here.`,
  };
}
