import { commsOf } from '@/engine';
import type { EventLogEntry, Reception } from '@/types/event.types';
import type { CommRecord, CommResult, SimulationState } from '@/types/simulation.types';

/** How a call went, in words (keys under `comms.`). */
export const COMM_STATUS: Record<CommResult, string> = {
  lost: 'comms.statusLost',
  detected: 'comms.statusDetected',
  awaiting: 'comms.statusAwaiting',
  answered: 'comms.statusAnswered',
  found: 'comms.statusFound',
  nothing: 'comms.statusNothing',
  partial: 'comms.statusPartial',
  garbled: 'comms.statusGarbled',
};

/** How an incoming message came through, in words (none for a clear one). */
export const RECEPTION: Record<Exclude<Reception, 'clear'>, string> = {
  partial: 'comms.rxPartial',
  garbled: 'comms.rxGarbled',
  unintelligible: 'comms.rxUnintelligible',
  lost: 'comms.rxLost',
};

/**
 * What a call's status reads: an answer to a call they only partly understood is a request to
 * repeat it, so it reads "only partly understood", not "answered".
 */
export function recordStatus(record: CommRecord): CommResult {
  return record.understood === 'partial' ? 'partial' : record.result;
}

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
