import type { StressConfig, StressKind } from '../types/config.types.ts';
import { audible } from './interference.ts';
import type { EventSeverity, RadioKind } from '../types/event.types.ts';
import type { SimulationContent, SimulationState, StressState } from '../types/simulation.types.ts';
import type { LogDraft } from './log.ts';
import { clamp } from './math.ts';
import { radioKind } from './radioKind.ts';
import { lanternLit } from './salvage.ts';

/**
 * The psychological side of Fatigue. There is no separate meter: stress is a hidden share of the
 * same Fatigue value the player sees.
 *
 * - Moments: events already in the log (the disaster, injuries, outages, breakdowns, running
 *   out, grim bulletins; good radio news, a good trip, repairs, recovering, the lights coming
 *   back) add or relieve a few points once, when they happen. The same kind again soon after
 *   counts half as much each time.
 * - Conditions: long stretches awake in the dark, or with no voice on the radio, pull the share
 *   slowly toward a ceiling, and only while they last. Time alone adds nothing.
 * - Recovery: with light (or asleep) and nothing bad lately, the share fades slowly. Sleep does
 *   not wipe it: the body's fatigue recovers in sleep down to this share, not below.
 *
 * Every change to the share moves Fatigue by the same amount, so the two never drift apart.
 */

const NONE: StressState = {
  strain: 0,
  darkHours: 0,
  lastNewsTick: 0,
  lastBadTick: null,
  recent: {},
};

export function stressConfig(content: SimulationContent): StressConfig | undefined {
  return content.config.human.fatigue.stress;
}

/** The stress bookkeeping of a game (older saves have none yet). */
export function stressOf(state: SimulationState): StressState {
  return state.stress ?? { ...NONE, lastNewsTick: state.tick, recent: {} };
}

/** Fatigue points from stress, which sleep cannot take away. */
export function strainOf(state: SimulationState): number {
  return state.stress?.strain ?? 0;
}

const GOOD_NEWS = new Set<RadioKind>(['sweep', 'sweepToday', 'drop', 'lockdown']);

const SEVERITY: Record<EventSeverity, number> = { critical: 1, warning: 0.6, info: 0.3 };

/** What a log entry of this hour means for the mind, if anything. */
export function stressKindOf(
  e: Pick<LogDraft, 'eventId' | 'title' | 'category' | 'severity' | 'radio'>,
  content: SimulationContent,
): { kind: StressKind; weight: number } | null {
  const id = e.eventId;
  const one = (kind: StressKind) => ({ kind, weight: 1 });
  if (id === 'quake-injury' || id === 'expedition-injured') return one('injury');
  if (id === 'power-outage') return one('outage');
  if (id.startsWith('breakdown-') || id.startsWith('quake-failure-')) return one('breakdown');
  if (id === 'food-out' || id === 'water-out') return one('suppliesOut');
  if (id.startsWith('repaired-')) return one('repair');
  if (id === 'illness-recovered') return one('recovered');
  if (id === 'lockdown-over') return one('hope');
  if (id === 'expedition-cache' || id === 'expedition-supplies') return one('tripSuccess');
  if (id === 'expedition-scraps') return { kind: 'tripSuccess', weight: 0.5 };
  if (e.category === 'radio') {
    const kind = radioKind(e);
    if (kind && GOOD_NEWS.has(kind)) return one('hope');
    if (kind === 'bulletin') return one('badNews');
    return null;
  }
  // The catastrophe itself, in any scenario: shocks scaled by how serious they are.
  if (e.category === 'disaster') return { kind: 'trauma', weight: SEVERITY[e.severity] };
  const random = content.events.find((d) => d.id === id);
  if (random) {
    const t = random.effect.type;
    if (t === 'injury') return one('injury');
    if (t === 'structuralDamage') return one('crack');
    if (t === 'equipmentFailure' || t === 'equipmentDamage') return one('breakdown');
  }
  // Physical crises (thirst, hunger, cold, exhaustion) already weigh on the body: not counted.
  return null;
}

export interface StressHour {
  /** Awake and at home this hour. */
  awakeAtHome: boolean;
  asleep: boolean;
}

/**
 * One hour of the mind, after the hour's events are known. Moves the hidden share and Fatigue
 * together. Returns the change in Fatigue. Mutates the draft.
 */
export function stepStress(
  draft: SimulationState,
  content: SimulationContent,
  logs: readonly LogDraft[],
  hour: StressHour,
): number {
  const cfg = stressConfig(content);
  if (!cfg || !draft.human.alive) return 0;
  const s = (draft.stress = stressOf(draft));
  const tick = draft.tick;
  const before = s.strain;
  let delta = 0;
  let bad = false;

  // Moments, each once: this hour's log entries.
  for (const e of logs) {
    // News: anything heard on the radio (not the survivor's own calls, not bare static).
    if (e.category === 'radio' && e.radio !== 'outgoing' && audible(e.reception))
      s.lastNewsTick = tick;
    const m = stressKindOf(e, content);
    if (!m) continue;
    const base = cfg.events[m.kind];
    const last = s.recent[m.kind];
    const n = last && tick - last.tick <= cfg.repeatWindowHours ? last.n : 0;
    s.recent[m.kind] = { n: n + 1, tick };
    delta += base * m.weight * 0.5 ** n;
    if (base > 0) bad = true;
  }

  // Light at home: the lights have power, or the lantern is lit.
  const lights = draft.shelter.power.loads.lights ?? draft.shelter.power.loads.essentials;
  const lit = lights >= 1 || lanternLit(draft, content);
  if (hour.awakeAtHome) {
    if (lit) {
      if (s.darkHours >= cfg.dark.graceHours) {
        const last = s.recent.lightsBack;
        const n = last && tick - last.tick <= cfg.repeatWindowHours ? last.n : 0;
        s.recent.lightsBack = { n: n + 1, tick };
        delta += cfg.events.lightsBack * 0.5 ** n;
      }
      s.darkHours = 0;
    } else s.darkHours += 1;
  }

  // Lasting conditions: a slow pull toward their ceiling, only while they last.
  const pulls: number[] = [];
  if (hour.awakeAtHome && s.darkHours > cfg.dark.graceHours) pulls.push(pull(s, cfg.dark));
  if (hour.awakeAtHome && tick - s.lastNewsTick > cfg.silence.graceHours)
    pulls.push(pull(s, cfg.silence));
  // Two conditions at once do not add up twice: the stronger one counts.
  const pulled = Math.max(0, ...pulls);
  delta += pulled;

  // Settling down: light (or sleep), and nothing bad lately.
  if (bad) s.lastBadTick = tick;
  const calm = s.lastBadTick === null || tick - s.lastBadTick >= cfg.recovery.calmHours;
  if (calm && pulled === 0) {
    if (hour.asleep) delta -= cfg.recovery.asleepPerHour;
    else if (hour.awakeAtHome && lit) delta -= cfg.recovery.litAwakePerHour;
  }

  s.strain = clamp(before + delta, 0, cfg.max);
  const change = s.strain - before;
  const fatigue = clamp(draft.human.fatigue + change, 0, 100);
  draft.human.fatigue = fatigue;
  // Fatigue is capped at 100: the share never exceeds it.
  s.strain = Math.min(s.strain, fatigue);
  return change;
}

function pull(s: StressState, c: StressConfig['dark']): number {
  return Math.max(0, (c.target - s.strain) * c.ratePerHour);
}
