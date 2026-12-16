import type { EventCategory, EventSeverity } from './event.types.ts';

/** How the player says they feel, picked on a journal page (optional). */
export type JournalMood = 'hopeful' | 'concerned' | 'tired' | 'determined' | 'fearful' | 'calm';

export const JOURNAL_MOODS: readonly JournalMood[] = [
  'hopeful',
  'concerned',
  'tired',
  'determined',
  'fearful',
  'calm',
];

/** How the story ended, on the journal's last page. */
export type JournalEnding = 'survived' | 'rescued' | 'abandoned';

/** The survivor's state when the page was written, read from the simulation. */
export type JournalCondition = 'steady' | 'strained' | 'weak' | 'critical';

/** A logged event the page was written from (copied, so it outlives the trimmed event log). */
export interface JournalMoment {
  tick: number;
  eventId: string;
  title: string;
  category: EventCategory;
  severity: EventSeverity;
}

/** One page of the journal: three survival days, written as the survivor goes to sleep. */
export interface JournalEntry {
  /** Unique within a game: `journal-<period>`. */
  id: string;
  /** 0-based count of pages written before this one. */
  period: number;
  /** Survival days covered, 1-based and inclusive (as shown to the player). */
  fromDay: number;
  toDay: number;
  /** Game date of the last day covered, `YYYY-MM-DD`. */
  date: string;
  /** Ticks covered: from the end of the previous page up to the hour the page was written. */
  fromTick: number;
  toTick: number;
  /** When the page was written, in game time (the engine never reads the clock). */
  createdTick: number;
  title: string;
  /** First-person narrative, one string per paragraph. */
  paragraphs: string[];
  /** The events the narrative was written from. */
  moments: JournalMoment[];
  condition: JournalCondition;
  /** The player's own reflection: optional, editable at any time. */
  mood: JournalMood | null;
  reflection: string;
  /** Real time of the player's last edit (ISO), supplied by the caller. */
  editedAt: string | null;
  /** The stocktaking written when the shelter is sealed (absent on the three-day pages). */
  kind?: 'supplies';
  /** Set on the last page, written when the story ends (absent on regular pages). */
  ending?: JournalEnding;
  /** Which line about the survivor's state of mind the page has, if any (not repeated next). */
  mind?: string;
}

/** Figures at the start of the period, to tell how the survivor fared over it. */
export interface JournalBaseline {
  health: number;
  foodKcal: number;
  potableWaterL: number;
  trips: number;
  structural: number;
  /** Fatigue from stress when the period began (absent in older saves: none). */
  strain?: number;
}

export interface JournalState {
  entries: JournalEntry[];
  /** First tick of the period the next page will cover. */
  sinceTick: number;
  /** First survival day (0-based) the next page covers. */
  fromDay: number;
  /** Survival day (0-based) on whose sleep the next page is written: every third day. */
  dueDay: number;
  baseline: JournalBaseline;
}
