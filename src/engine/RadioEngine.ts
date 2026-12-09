import type { RadioSpeaker } from '../types/event.types.ts';
import type {
  DayWindow,
  SimulationContent,
  SimulationState,
  SituationReport,
} from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import { isOperational } from './equipment.ts';
import { lockdownDays } from './lockdown.ts';
import { hashRandom } from './RandomGenerator.ts';
import { computeWeather } from './ShelterEngine.ts';
import { getTimeInfo, type TimeInfo } from './TimeEngine.ts';

/**
 * The radio and the world it listens to.
 *
 * Rescue sweeps and supply drops happen whether or not anyone is listening: their days are derived
 * from the seed (hash, not the event stream), so the world is the same with or without a radio.
 * The radio only *reveals* them — every evening at the broadcast hour, if it works and has power.
 * A trip outside that ends during a sweep is far more likely to end in rescue; during a drop it is
 * far more likely to find supplies. Both only start once the lockdown is over (`firstDay` counts
 * from the first day the hatch may open).
 */

function windows(
  seed: number,
  label: string,
  firstDay: number,
  gap: [number, number],
  length: number,
  lastDay: number,
): DayWindow[] {
  const list: DayWindow[] = [];
  let day = firstDay + Math.floor(hashRandom(seed, label, 'first') * gap[0] * 0.5);
  for (let i = 0; day <= lastDay; i++) {
    list.push({ fromDay: day, toDay: Math.min(lastDay, day + length - 1) });
    day += gap[0] + Math.floor(hashRandom(seed, label, i) * (gap[1] - gap[0] + 1));
  }
  return list;
}

/** Every rescue sweep of this game (survival day indices). */
export function rescueSweeps(seed: number, content: SimulationContent): DayWindow[] {
  const s = content.config.radio.sweeps;
  return windows(
    seed,
    'sweep',
    lockdownDays(content) + s.firstDay,
    s.gapDays,
    s.lengthDays,
    content.scenario.durationDays - 1,
  );
}

/** Every supply drop of this game (survival day indices). */
export function supplyDrops(seed: number, content: SimulationContent): DayWindow[] {
  const d = content.config.radio.drops;
  return windows(
    seed,
    'drop',
    lockdownDays(content) + d.firstDay,
    d.gapDays,
    d.lengthDays,
    content.scenario.durationDays - 1,
  );
}

const inWindow = (w: DayWindow, day: number) => day >= w.fromDay && day <= w.toDay;

export function sweepOnDay(
  seed: number,
  day: number,
  content: SimulationContent,
): DayWindow | null {
  return rescueSweeps(seed, content).find((w) => inWindow(w, day)) ?? null;
}

export function dropOnDay(seed: number, day: number, content: SimulationContent): DayWindow | null {
  return supplyDrops(seed, content).find((w) => inWindow(w, day)) ?? null;
}

/** Whether the radio can receive this hour. */
export function radioWorks(state: SimulationState): boolean {
  // Hand-crank receiver: it needs no power from the shelter, only to be installed and intact.
  return isOperational(state.shelter.equipment.radio);
}

function pickText(list: readonly string[], seed: number, ...labels: (string | number)[]): string {
  if (list.length === 0) return '';
  return list[Math.floor(hashRandom(seed, ...labels) * list.length)] ?? list[0] ?? '';
}

function dateLabel(day: number, content: SimulationContent): string {
  const t = getTimeInfo(day * 24, content.scenario);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${t.day} ${months[t.month - 1] ?? ''}`;
}

/**
 * The anchor's news of the damage. Each third of the scenario has its own list, spread evenly over
 * that third. A report is due once its slot starts; if another broadcast takes the evening it goes
 * out on the next one, so every report is heard once and in order (unless the radio is silent
 * past the end of the scenario). Other evenings fall back to forecasts and survivor chatter.
 */
function dueReport(day: number, heard: number, content: SimulationContent): SituationReport | null {
  const { early, middle, late } = content.radio.situation;
  const all = [...early, ...middle, ...late];
  const next = all[heard];
  if (next === undefined) return null;
  const third = content.scenario.durationDays / 3;
  const [phase, list, offset] =
    heard < early.length
      ? [0, early, 0]
      : heard < early.length + middle.length
        ? [1, middle, early.length]
        : [2, late, early.length + middle.length];
  const dueDay = phase * third + ((heard - offset) * third) / list.length;
  return day >= dueDay ? next : null;
}

function broadcast(
  title: string,
  message: string,
  important: boolean,
  speaker: RadioSpeaker,
): LogDraft {
  return {
    eventId: 'radio',
    title,
    message,
    severity: important ? 'warning' : 'info',
    category: 'radio',
    origin: 'random',
    speaker,
  };
}

/**
 * The nightly broadcast. Runs after the power system so it knows whether the radio has power.
 * Deterministic: texts and schedule come from hashes of the seed. Mutates `draft.radio`.
 */
export function stepRadio(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
): LogDraft[] {
  const cfg = content.config.radio;
  if (time.hourOfDay !== cfg.broadcastHour || !radioWorks(draft) || draft.expedition) return [];
  const seed = draft.seed;
  const day = time.dayIndex;
  const script = content.radio;
  draft.radio.messagesHeard += 1;

  // The evening before the hatch may open, the army lifts the lockdown.
  if (day === lockdownDays(content) - 1)
    return [
      broadcast(
        'Radio: lockdown lifted',
        script.lockdownLifted,
        true,
        script.voices.lockdownLifted,
      ),
    ];

  const announced = rescueSweeps(seed, content).find(
    (w) => w.fromDay - day > 0 && w.fromDay - day <= cfg.sweeps.noticeDays,
  );
  if (announced) {
    if (!draft.radio.knownSweeps.some((w) => w.fromDay === announced.fromDay))
      draft.radio.knownSweeps.push(announced);
    const text = pickText(script.sweepAnnounce, seed, 'sweep-text', announced.fromDay)
      .replace('{from}', dateLabel(announced.fromDay, content))
      .replace('{to}', dateLabel(announced.toDay, content));
    return [broadcast('Radio: rescue team coming', text, true, script.voices.sweepAnnounce)];
  }

  const sweep = sweepOnDay(seed, day, content);
  if (sweep) {
    if (!draft.radio.knownSweeps.some((w) => w.fromDay === sweep.fromDay))
      draft.radio.knownSweeps.push(sweep);
    return [
      broadcast(
        'Radio: rescue team in your district',
        pickText(script.sweepToday, seed, 'sweep-today', day),
        true,
        script.voices.sweepToday,
      ),
    ];
  }

  const drop = dropOnDay(seed, day, content);
  if (drop && drop.fromDay === day) {
    draft.radio.knownDrops.push(drop);
    const place = pickText(script.places, seed, 'drop-place', day);
    const text = pickText(script.dropAnnounce, seed, 'drop-text', day).replace('{place}', place);
    return [broadcast('Radio: supply drop', text, true, script.voices.dropAnnounce)];
  }

  const report = dueReport(day, draft.radio.reportsHeard ?? 0, content);
  if (report) {
    draft.radio.reportsHeard = (draft.radio.reportsHeard ?? 0) + 1;
    const title = report.bulletin ? 'Radio: emergency bulletin' : 'Radio: situation report';
    return [broadcast(title, report.text, false, report.speaker)];
  }
  if (day % cfg.chatterEveryDays !== 0) return [];
  if (hashRandom(seed, 'forecast', day) < 0.3) {
    const tomorrow = computeWeather(
      seed,
      getTimeInfo((day + 1) * 24, content.scenario),
      content.scenario,
    );
    const threshold =
      content.catalog.find((c) => c.id === 'rainCollector')?.params.rainBelowSunlight ?? 0;
    const rain = tomorrow.sunlight < threshold;
    return [
      broadcast(
        'Radio: weather',
        pickText(rain ? script.forecastRain : script.forecastDry, seed, 'forecast-text', day),
        false,
        script.voices.forecast,
      ),
    ];
  }
  const slot = Math.floor(day / cfg.chatterEveryDays);
  const card = chatterDeck(seed, content)[
    slot % Math.max(1, script.chatter.length + script.personal.length)
  ];
  if (!card) return [];
  return [
    broadcast(
      card.personal ? 'Radio: looking for someone' : 'Radio',
      card.text,
      false,
      card.personal ? script.voices.personal : script.voices.chatter,
    ),
  ];
}

/**
 * This game's order of chatter and family messages: both lists shuffled together by the seed.
 * Each chatter evening plays the next card, so nothing repeats within a game, and since there are
 * more cards than chatter evenings, every game hears a different selection.
 */
export function chatterDeck(
  seed: number,
  content: SimulationContent,
): { text: string; personal: boolean }[] {
  const script = content.radio;
  return [
    ...script.chatter.map((text) => ({ text, personal: false })),
    ...script.personal.map((text) => ({ text, personal: true })),
  ]
    .map((card, i) => ({ card, key: hashRandom(seed, 'chatter-deck', i) }))
    .sort((a, b) => a.key - b.key)
    .map(({ card }) => card);
}
