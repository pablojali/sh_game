import type { ScenarioDefinition, SimulationConfig } from '../types/config.types.ts';
import type { SleepPriority } from '../types/human.types.ts';

/**
 * Time model.
 *
 * - One tick = one simulated hour. Tick 0 is the moment of the disaster.
 * - A survival day is 24 ticks; day 1 covers ticks 0–23. Days roll over at the scenario's
 *   start hour (06:00 for the earthquake), which is when daily decisions are reviewed.
 * - Playback (pause / normal / fast-forward) is pure arithmetic here; the UI owns the timer.
 */

export const HOURS_PER_DAY = 24;
const MS_PER_HOUR = 3_600_000;

export interface TimeInfo {
  tick: number;
  /** 0-based survival day. */
  dayIndex: number;
  /** 1-based survival day shown to the player. */
  dayNumber: number;
  hourOfDay: number;
  /** 1–366. */
  dayOfYear: number;
  year: number;
  month: number;
  day: number;
  /** True on the first hour of a survival day. */
  isDayStart: boolean;
}

function startEpochMs(scenario: ScenarioDefinition): number {
  const [y, m, d] = scenario.startDate.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, scenario.startHour);
}

export function getTimeInfo(tick: number, scenario: ScenarioDefinition): TimeInfo {
  const date = new Date(startEpochMs(scenario) + tick * MS_PER_HOUR);
  const year = date.getUTCFullYear();
  const dayOfYear =
    Math.floor(
      (Date.UTC(year, date.getUTCMonth(), date.getUTCDate()) - Date.UTC(year, 0, 1)) / 86_400_000,
    ) + 1;
  const dayIndex = Math.floor(tick / HOURS_PER_DAY);
  return {
    tick,
    dayIndex,
    dayNumber: dayIndex + 1,
    hourOfDay: date.getUTCHours(),
    dayOfYear,
    year,
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    isDayStart: tick % HOURS_PER_DAY === 0,
  };
}

export function totalTicks(scenario: ScenarioDefinition): number {
  return scenario.durationDays * HOURS_PER_DAY;
}

export function hoursUntilNextDay(tick: number): number {
  return HOURS_PER_DAY - (tick % HOURS_PER_DAY);
}

/** Survival progress, 0–1. */
export function survivalProgress(tick: number, scenario: ScenarioDefinition): number {
  return Math.min(1, tick / totalTicks(scenario));
}

export function sleepHours(priority: SleepPriority, config: SimulationConfig): number {
  return config.schedule.sleepHours[priority];
}

/** Whether the occupant sleeps during the given clock hour. */
export function isSleepHour(
  hourOfDay: number,
  priority: SleepPriority,
  config: SimulationConfig,
): boolean {
  const sinceBedtime = (hourOfDay - config.schedule.bedtimeHour + HOURS_PER_DAY) % HOURS_PER_DAY;
  return sinceBedtime < sleepHours(priority, config);
}

// ---------------------------------------------------------------------------------------------
// Playback control
// ---------------------------------------------------------------------------------------------

export type PlaybackSpeed = 'paused' | 'normal';

export interface PlaybackState {
  speed: PlaybackSpeed;
  /** Real milliseconds accumulated towards the next simulated hour. */
  accumulatorMs: number;
}

export const INITIAL_PLAYBACK: PlaybackState = { speed: 'paused', accumulatorMs: 0 };

/**
 * Converts elapsed real time into a whole number of simulated hours to process. Hours pass more
 * slowly while the survivor is awake in the shelter (`awake`) than asleep or outside.
 * Paused playback never advances; the frame budget caps catch-up after a stalled tab.
 */
export function ticksForElapsed(
  playback: PlaybackState,
  elapsedMs: number,
  config: SimulationConfig,
  maxTicksPerFrame = 48,
  awake = false,
): { ticks: number; playback: PlaybackState } {
  if (playback.speed === 'paused' || elapsedMs <= 0) {
    return {
      ticks: 0,
      playback: {
        ...playback,
        accumulatorMs: playback.speed === 'paused' ? 0 : playback.accumulatorMs,
      },
    };
  }
  const msPerHour = awake ? config.playback.awake : config.playback[playback.speed];
  const total = playback.accumulatorMs + elapsedMs;
  const ticks = Math.min(maxTicksPerFrame, Math.floor(total / msPerHour));
  const remainder = ticks === maxTicksPerFrame ? 0 : total - ticks * msPerHour;
  return { ticks, playback: { speed: playback.speed, accumulatorMs: remainder } };
}
