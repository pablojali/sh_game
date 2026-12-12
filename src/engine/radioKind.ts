import type { EventLogEntry, RadioKind } from '../types/event.types.ts';
import { say } from './text.ts';

/** Key of each kind's name ("weather"); chatter has none. */
export const RADIO_KIND_KEYS: Record<Exclude<RadioKind, 'chatter'>, string> = {
  personal: 'log.radioKindPersonal',
  weather: 'log.radioKindWeather',
  report: 'log.radioKindReport',
  bulletin: 'log.radioKindBulletin',
  sweep: 'log.radioKindSweep',
  sweepToday: 'log.radioKindSweepToday',
  drop: 'log.radioKindDrop',
  lockdown: 'log.radioKindLockdown',
  outgoing: 'log.radioKindOutgoing',
  answer: 'log.radioKindAnswer',
  scan: 'log.radioKindScan',
};

/** English titles of older saves' broadcasts. */
const LEGACY_TITLES: Record<string, RadioKind> = {
  Radio: 'chatter',
  'Radio: looking for someone': 'personal',
  'Radio: weather': 'weather',
  'Radio: situation report': 'report',
  'Radio: emergency bulletin': 'bulletin',
  'Radio: rescue team coming': 'sweep',
  'Radio: rescue team in your district': 'sweepToday',
  'Radio: supply drop': 'drop',
  'Radio: lockdown lifted': 'lockdown',
};

/** What kind of broadcast a log entry is (null: not a broadcast). */
export function radioKind(
  e: Pick<EventLogEntry, 'category' | 'radio' | 'title' | 'reception'>,
): RadioKind | null {
  if (e.category !== 'radio') return null;
  // Nothing could be made out: only static, whatever was on the air.
  if (e.reception === 'unintelligible' || e.reception === 'lost') return 'chatter';
  return e.radio ?? LEGACY_TITLES[e.title] ?? 'chatter';
}

/** What a broadcast is about, in the game's language ("weather"); empty for chatter. */
export function radioHeadline(
  e: Pick<EventLogEntry, 'category' | 'radio' | 'title' | 'reception'>,
): string {
  const kind = radioKind(e);
  return kind && kind !== 'chatter' ? say(RADIO_KIND_KEYS[kind]) : '';
}
