import { commsOf } from '@/engine';
import type { EventLogEntry } from '@/types/event.types';
import type { CommRecord, CommResult, SimulationState } from '@/types/simulation.types';

/** How a call went, in words (keys under `comms.`). */
export const COMM_STATUS: Record<CommResult, string> = {
  lost: 'comms.statusLost',
  detected: 'comms.statusDetected',
  awaiting: 'comms.statusAwaiting',
  answered: 'comms.statusAnswered',
  found: 'comms.statusFound',
  nothing: 'comms.statusNothing',
};

export interface HistoryRow {
  entry: EventLogEntry;
  sent: boolean;
  record: CommRecord | undefined;
}

/**
 * The radio log: every broadcast heard and every call made, newest first. A call shows how it
 * went (its record), which can change later: "answer on its way" becomes "answered".
 */
export function radioHistory(game: SimulationState, limit = 12): HistoryRow[] {
  const records = commsOf(game).records;
  const used = new Set<CommRecord>();
  const rows: HistoryRow[] = [];
  for (const entry of game.events) {
    if (entry.category !== 'radio') continue;
    const sent = entry.radio === 'outgoing';
    const record =
      sent || entry.radio === 'scan'
        ? records.find((r) => r.tick === entry.tick && !used.has(r))
        : undefined;
    if (record) used.add(record);
    rows.push({ entry, sent, record });
  }
  return rows.slice(-limit).reverse();
}
