import type { SessionRecord } from '@/app/persistence/types';
import { dataValues } from '@/data/files';
import { deserializeGame } from '@/engine';
import type { SimulationState } from '@/types/simulation.types';

export const SCENARIO_NAMES = Object.fromEntries(
  (dataValues().scenarioIndex as { id: string; name: string }[]).map((s) => [s.id, s.name]),
);

export const OUTCOME_LABEL: Record<SessionRecord['summary']['status'], string> = {
  running: 'In progress',
  survived: 'Survived',
  rescued: 'Rescued',
  deceased: 'Did not survive',
  abandoned: 'Abandoned',
};

/** The game saved in a session, or null if neither its save nor the backup can be read. */
export function sessionGame(record: SessionRecord): SimulationState | null {
  for (const data of [record.saveData, record.backupData]) {
    if (!data) continue;
    try {
      return deserializeGame(data).state;
    } catch {
      // Try the backup.
    }
  }
  return null;
}

export const isFinished = (record: SessionRecord) => record.summary.status !== 'running';
