import type { SessionRecord } from '@/app/persistence/types';
import { dataValues } from '@/data/files';
import { deserializeGame } from '@/engine';
import { t } from '@/i18n/i18n';
import type { SimulationState } from '@/types/simulation.types';

export const SCENARIO_NAMES = Object.fromEntries(
  (dataValues().scenarioIndex as { id: string; name: string }[]).map((s) => [s.id, s.name]),
);

const OUTCOME_KEY: Record<SessionRecord['summary']['status'], string> = {
  running: 'account.inProgress',
  survived: 'account.survived',
  rescued: 'account.rescued',
  deceased: 'account.deceased',
  abandoned: 'account.abandoned',
};

/** How a saved game ended, in the current language. */
export function outcomeLabel(status: SessionRecord['summary']['status']): string {
  return t(OUTCOME_KEY[status]);
}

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
