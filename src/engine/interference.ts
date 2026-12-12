import type { CommsConfig, InterferenceConfig } from '../types/config.types.ts';
import type { Reception } from '../types/event.types.ts';
import type {
  CommUnderstood,
  SimulationContent,
  SimulationState,
} from '../types/simulation.types.ts';
import { efficiency, isOperational } from './equipment.ts';
import { hashRandom } from './RandomGenerator.ts';
import { computeWeather } from './ShelterEngine.ts';
import { say } from './text.ts';
import { getTimeInfo } from './TimeEngine.ts';

/**
 * Static, weak signals and messages that only partly come through: the conditions on the air,
 * shared by the evening broadcasts (`RadioEngine`) and the survivor's own calls (`RadioComms`).
 *
 * Nothing here is a coin toss on its own. The clarity of the air at an hour follows the game:
 * - the signal: the radio's condition, and the shelter's power (the hand crank alone carries less);
 * - static: channels jammed with calls the first days, rain, an aftershock in the last hours.
 * Each message then gets one roll, a hash of the seed and the message (its tick and what it is),
 * so the same game always hears the same thing and a reload never changes it. What was heard is
 * written into the log entry itself: a partial message keeps its gaps after a reload.
 */

export const INTERFERENCE_DEFAULTS: InterferenceConfig = {
  crowdedStatic: 0.2,
  rainStatic: 0.15,
  aftershockStatic: 0.2,
  aftershockHours: 3,
  maxStatic: 0.5,
  heavyStatic: 0.3,
  clearFrom: 0.75,
  weakFrom: 0.45,
  incoming: {
    clear: 0.85,
    partial: 0.1,
    garbled: 0.05,
    garbledWeak: 0.15,
    unintelligible: 0.03,
    unintelligibleWeak: 0.15,
  },
  outgoing: { full: 0.1, fullPerClarity: 0.8, partial: 0.15 },
  answerRetries: 2,
  retryHours: 2,
};

export const COMMS_DEFAULTS: CommsConfig = {
  cooldownHours: 24,
  scanCooldownHours: 6,
  replyWindowHours: 24,
  answerDelayHours: [1, 4],
  chances: {
    sos: { detect: 0.8, answer: 0.5 },
    location: { detect: 0.75, answer: 0.6 },
    survivors: { detect: 0.7, answer: 0.6 },
    reply: { detect: 0.9, answer: 0.8 },
  },
  unpoweredRange: 0.6,
  listening: { lockdown: 0.5, open: 0.7, sweepSoon: 0.85, sweepNow: 1 },
  crowded: { days: 5, factor: 0.6 },
  maxSos: 3,
  rescueWeightPerSos: 0.5,
  locatedRescueWeight: 2,
  hatchRescue: { hour: 11, chance: 0.35, perSos: 0.1, max: 0.65 },
  scan: { group: 0.45, relay: 0.35 },
  dropTip: 0.5,
  interference: INTERFERENCE_DEFAULTS,
};

export function commsConfig(content: SimulationContent): CommsConfig {
  return content.config.radio.comms ?? COMMS_DEFAULTS;
}

export function interferenceConfig(content: SimulationContent): InterferenceConfig {
  return commsConfig(content).interference ?? INTERFERENCE_DEFAULTS;
}

// ---------------------------------------------------------------------------------------------
// The air
// ---------------------------------------------------------------------------------------------

/** Some power in the shelter: stored in the battery, from the sun or the generator. */
export function hasPower(state: SimulationState): boolean {
  return (
    state.resources.batteryWh > 0 ||
    state.shelter.power.solarW > 0 ||
    state.shelter.generatorRunning
  );
}

/** How the signal is right now, as the radio shows it. */
export type SignalQuality = 'clear' | 'weak' | 'veryWeak' | 'interference' | 'lost';

export interface AirConditions {
  /** How far a call carries: 0 (silent) to 1, from the radio's condition and the power. */
  value: number;
  powered: boolean;
  /** Static this hour (0–maxStatic): jammed channels, rain, a recent aftershock. */
  static: number;
  /** What gets through: the signal less the static (0–1). */
  clarity: number;
  quality: SignalQuality;
}

/** The conditions on the air this hour. Deterministic: only the game state and its seed. */
export function airConditions(state: SimulationState, content: SimulationContent): AirConditions {
  const cfg = commsConfig(content);
  const ic = interferenceConfig(content);
  const radio = state.shelter.equipment.radio;
  const powered = hasPower(state);
  const value = isOperational(radio)
    ? efficiency(radio, content) * (powered ? 1 : cfg.unpoweredRange)
    : 0;
  const day = Math.floor(state.tick / 24);
  let noise = 0;
  if (day < cfg.crowded.days) noise += ic.crowdedStatic;
  const threshold =
    content.catalog.find((c) => c.id === 'rainCollector')?.params.rainBelowSunlight ?? 0;
  const weather = computeWeather(
    state.seed,
    getTimeInfo(state.tick, content.scenario),
    content.scenario,
  );
  if (weather.sunlight < threshold) noise += ic.rainStatic;
  const since = state.tick - ic.aftershockHours;
  if (state.events.some((e) => e.eventId === 'aftershock' && e.tick >= since))
    noise += ic.aftershockStatic;
  noise = Math.min(ic.maxStatic, noise);
  const clarity = value * (1 - noise);
  const quality: SignalQuality =
    value <= 0
      ? 'lost'
      : noise >= ic.heavyStatic
        ? 'interference'
        : clarity >= ic.clearFrom
          ? 'clear'
          : clarity >= ic.weakFrom
            ? 'weak'
            : 'veryWeak';
  return { value, powered, static: noise, clarity, quality };
}

/**
 * How an incoming message comes through, from the clarity of the air and one roll (a hash of the
 * seed and `labels`, which name the message). Clear air gives mostly clear messages; a weak
 * signal or heavy static gives more fragments, noise and silence.
 */
export function receive(
  state: SimulationState,
  content: SimulationContent,
  ...labels: (string | number)[]
): Reception {
  const { clarity } = airConditions(state, content);
  if (clarity <= 0) return 'lost';
  const b = interferenceConfig(content).incoming;
  const r = hashRandom(state.seed, 'rx', ...labels);
  let edge = b.clear * clarity;
  if (r < edge) return 'clear';
  edge += b.partial;
  if (r < edge) return 'partial';
  edge += b.garbled + b.garbledWeak * (1 - clarity);
  if (r < edge) return 'garbled';
  edge += b.unintelligible + b.unintelligibleWeak * (1 - clarity);
  if (r < edge) return 'unintelligible';
  return 'lost';
}

/** How much of a call that was picked up the other side understood (one roll per call). */
export function understanding(
  state: SimulationState,
  content: SimulationContent,
  id: string,
): CommUnderstood {
  const { clarity } = airConditions(state, content);
  const o = interferenceConfig(content).outgoing;
  const r = hashRandom(state.seed, 'comms', id, 'understood');
  const full = o.full + o.fullPerClarity * clarity;
  if (r < full) return 'full';
  if (r < full + o.partial) return 'partial';
  return 'none';
}

// ---------------------------------------------------------------------------------------------
// What is heard
// ---------------------------------------------------------------------------------------------

/** Whether the message's information got through (clear, or only some words missing at most). */
export const understood = (reception: Reception | undefined): boolean =>
  reception === undefined || reception === 'clear';

/** Whether anything at all could be made out (a reply makes sense). */
export const audible = (reception: Reception | undefined): boolean =>
  reception !== 'unintelligible' && reception !== 'lost';

const CUES: Record<'partial' | 'garbled', string[]> = {
  partial: ['log.rxBreaking', 'log.rxFragments', 'log.rxInterrupted'],
  garbled: ['log.rxStatic', 'log.rxVoiceLost'],
};

const spaced = (text: string) => / /.test(text.trim());

/** The pieces a message breaks into: clauses, or a few words (or characters) at a time. */
function pieces(text: string, fine: boolean): string[] {
  if (!fine) {
    const clauses = text.split(/(?<=[.,;:!?…。，、！？；：])\s*/).filter((p) => p.trim());
    if (clauses.length >= 3) return clauses;
  }
  const size = fine ? 2 : 3;
  if (spaced(text)) {
    const words = text.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(' '));
    return out;
  }
  const chars = [...text];
  const step = fine ? 3 : 5;
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += step) out.push(chars.slice(i, i + step).join(''));
  return out;
}

/**
 * What is left of a message under interference: some pieces lost, each run of lost pieces
 * shown as a gap. Always keeps something and always loses something.
 */
export function fragment(
  text: string,
  seed: number,
  heavy: boolean,
  ...labels: (string | number)[]
): string {
  const parts = pieces(text, heavy);
  if (parts.length < 2) return say('log.rxGap');
  const drop = heavy ? 0.65 : 0.35;
  const rolls = parts.map((_, i) => hashRandom(seed, 'fragment', ...labels, i));
  const keep = rolls.map((r) => r >= drop);
  // Partly heard keeps at least half of it (the highest rolls); heavy interference may not.
  const least = heavy ? 1 : Math.ceil(parts.length / 2);
  const order = rolls.map((r, i) => [r, i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (keep.filter(Boolean).length >= least) break;
    keep[i] = true;
  }
  if (keep.every(Boolean)) keep[parts.length - 1] = false;
  const gap = say('log.rxGap');
  const out: string[] = [];
  parts.forEach((p, i) => {
    if (keep[i]) out.push(p.trim());
    else if (out.at(-1) !== gap) out.push(gap);
  });
  return out.join(spaced(text) ? ' ' : '');
}

/**
 * The words heard of a message, as written in the log. `template` may carry `{placeholders}` with
 * the key facts (dates, a place, a group): heard partly, exactly those are lost; with no facts to
 * lose, some of the words are. A short cue says what the air was like. Unintelligible: only that
 * a voice was there.
 */
export function heardText(
  reception: Reception,
  template: string,
  fills: Record<string, string>,
  seed: number,
  ...labels: (string | number)[]
): string {
  const fill = (with_: (key: string) => string) =>
    template.replace(/\{(\w+)\}/g, (all, key: string) => (key in fills ? with_(key) : all));
  switch (reception) {
    case 'clear':
      return fill((k) => fills[k] ?? '');
    case 'lost':
      return say('log.rxNothing');
    case 'unintelligible':
      return say('log.rxUnintelligible');
    case 'partial':
    case 'garbled': {
      const facts = Object.keys(fills).some((k) => template.includes(`{${k}}`));
      const gapped = fill(() => say('log.rxGap'));
      const body =
        reception === 'partial' && facts
          ? gapped
          : fragment(gapped, seed, reception === 'garbled', ...labels);
      const cues = CUES[reception];
      const cue =
        cues[Math.floor(hashRandom(seed, 'rx-cue', ...labels) * cues.length)] ?? cues[0] ?? '';
      return `${say(cue)} ${body}`;
    }
  }
}
