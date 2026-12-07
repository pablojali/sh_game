import type { EventLogEntry } from '../types/event.types.ts';
import type { SimulationState } from '../types/simulation.types.ts';

/** A log entry before it receives its sequence number and timestamp. */
export type LogDraft = Omit<EventLogEntry, 'seq' | 'tick'>;

/** Appends entries to the event log of a draft state, trimming the oldest beyond `limit`. */
export function appendLog(draft: SimulationState, entries: LogDraft[], limit: number): void {
  if (entries.length === 0) return;
  for (const entry of entries) {
    draft.events.push({ ...entry, seq: draft.nextEventSeq, tick: draft.tick });
    draft.nextEventSeq += 1;
  }
  if (draft.events.length > limit) {
    draft.events.splice(0, draft.events.length - limit);
  }
}
